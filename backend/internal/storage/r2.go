package storage

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strconv"
	"strings"
	"time"
)

const (
	r2Region          = "auto"
	r2Service         = "s3"
	emptyBodySHA256   = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
	unsignedPayload   = "UNSIGNED-PAYLOAD"
	PresignedURLTTL   = 5 * time.Minute
	maxPresignSeconds = 604800
	headerInspectMax  = 16
)

// ObjectStorage defines the minimal R2 operations needed by DocumentHandler (enables clean unit tests).
type ObjectStorage interface {
	PresignPut(objectKey string, contentType string, contentLength int64, expires time.Duration) (string, error)
	PresignGet(objectKey string, downloadFileName string, inline bool, expires time.Duration) (string, error)
	InspectObjectHeader(ctx context.Context, objectKey string) (headerBytes []byte, totalSizeBytes int64, exists bool, err error)
	DeleteObject(ctx context.Context, objectKey string) error
}

// R2Client implements zero-dependency AWS Signature V4 presigning and S3 API calls for Cloudflare R2.
type R2Client struct {
	endpointURL     *url.URL
	bucketName      string
	accessKeyID     string
	secretAccessKey string
	httpClient      *http.Client
	nowFunc         func() time.Time
}

// NewR2Client builds a Cloudflare R2 client targeting https://<accountID>.r2.cloudflarestorage.com.
func NewR2Client(accountID, bucketName, accessKeyID, secretAccessKey string) (*R2Client, error) {
	endpoint := fmt.Sprintf("https://%s.r2.cloudflarestorage.com", strings.TrimSpace(accountID))
	return NewR2ClientWithEndpoint(endpoint, bucketName, accessKeyID, secretAccessKey)
}

// NewR2ClientWithEndpoint allows overriding the R2 base URL (useful for mock transport tests).
func NewR2ClientWithEndpoint(endpoint, bucketName, accessKeyID, secretAccessKey string) (*R2Client, error) {
	parsed, err := url.Parse(strings.TrimRight(strings.TrimSpace(endpoint), "/"))
	if err != nil || parsed.Scheme == "" || parsed.Host == "" {
		return nil, errors.New("invalid R2 endpoint URL")
	}
	if strings.TrimSpace(bucketName) == "" || strings.TrimSpace(accessKeyID) == "" || strings.TrimSpace(secretAccessKey) == "" {
		return nil, errors.New("bucketName, accessKeyID, and secretAccessKey are required")
	}

	return &R2Client{
		endpointURL:     parsed,
		bucketName:      strings.TrimSpace(bucketName),
		accessKeyID:     strings.TrimSpace(accessKeyID),
		secretAccessKey: strings.TrimSpace(secretAccessKey),
		httpClient:      &http.Client{Timeout: 15 * time.Second},
		nowFunc:         time.Now,
	}, nil
}

// PresignPut returns a short-lived SigV4 presigned PUT URL locked to exact content-length, content-type, and host.
func (c *R2Client) PresignPut(objectKey string, contentType string, contentLength int64, expires time.Duration) (string, error) {
	if strings.TrimSpace(objectKey) == "" || strings.TrimSpace(contentType) == "" || contentLength <= 0 {
		return "", errors.New("objectKey, contentType, and positive contentLength are required")
	}
	signedHeaders := [][2]string{
		{"content-length", strconv.FormatInt(contentLength, 10)},
		{"content-type", strings.TrimSpace(contentType)},
		{"host", c.endpointURL.Host},
	}
	return c.presignURL(http.MethodPut, objectKey, nil, signedHeaders, expires)
}

// PresignGet returns a short-lived SigV4 presigned GET URL with a safe Content-Disposition header override.
func (c *R2Client) PresignGet(objectKey string, downloadFileName string, inline bool, expires time.Duration) (string, error) {
	if strings.TrimSpace(objectKey) == "" {
		return "", errors.New("objectKey is required")
	}
	mode := "attachment"
	if inline {
		mode = "inline"
	}
	safeName := sanitizeDispositionFilename(downloadFileName)
	extraQuery := [][2]string{
		{"response-content-disposition", fmt.Sprintf(`%s; filename="%s"`, mode, safeName)},
	}
	signedHeaders := [][2]string{
		{"host", c.endpointURL.Host},
	}
	return c.presignURL(http.MethodGet, objectKey, extraQuery, signedHeaders, expires)
}

// InspectObjectHeader fetches only the first 16 bytes (Range: bytes=0-15) and total size from R2.
// Uses at most 16 bytes of VPS RAM while catching file-type spoofing and size mismatches.
func (c *R2Client) InspectObjectHeader(ctx context.Context, objectKey string) ([]byte, int64, bool, error) {
	rangeHeader := fmt.Sprintf("bytes=0-%d", headerInspectMax-1)
	req, err := c.newSignedRequest(ctx, http.MethodGet, objectKey, [][2]string{
		{"range", rangeHeader},
	})
	if err != nil {
		return nil, 0, false, err
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return nil, 0, false, fmt.Errorf("r2 range inspect request: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode == http.StatusNotFound {
		return nil, 0, false, nil
	}
	if resp.StatusCode == http.StatusRequestedRangeNotSatisfiable {
		// Empty 0-byte object exists in storage; return size=0 so caller rejects and deletes it.
		return nil, 0, true, nil
	}
	if resp.StatusCode != http.StatusPartialContent && resp.StatusCode != http.StatusOK {
		return nil, 0, false, fmt.Errorf("r2 inspect unexpected status %d", resp.StatusCode)
	}

	headerBytes, err := io.ReadAll(io.LimitReader(resp.Body, headerInspectMax))
	if err != nil {
		return nil, 0, false, fmt.Errorf("read r2 header bytes: %w", err)
	}

	totalSize := parseTotalSizeFromResponse(resp, int64(len(headerBytes)))
	return headerBytes, totalSize, true, nil
}

// DeleteObject removes a 1-to-1 document object from R2.
func (c *R2Client) DeleteObject(ctx context.Context, objectKey string) error {
	req, err := c.newSignedRequest(ctx, http.MethodDelete, objectKey, nil)
	if err != nil {
		return err
	}

	resp, err := c.httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("r2 delete request: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()

	if resp.StatusCode != http.StatusNoContent && resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusNotFound {
		return fmt.Errorf("r2 delete unexpected status %d", resp.StatusCode)
	}
	return nil
}

func (c *R2Client) presignURL(
	method string,
	objectKey string,
	extraQuery [][2]string,
	headers [][2]string,
	expires time.Duration,
) (string, error) {
	expireSeconds := int(expires.Seconds())
	if expireSeconds < 1 || expireSeconds > maxPresignSeconds {
		return "", errors.New("presigned URL expiry must be between 1s and 7d")
	}

	now := c.nowFunc().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	credentialScope := fmt.Sprintf("%s/%s/%s/aws4_request", dateStamp, r2Region, r2Service)

	canonicalURI := c.canonicalPath(objectKey)
	canonicalHeaders, signedHeaderList := buildCanonicalHeaders(headers)

	queryParams := make([][2]string, 0, len(extraQuery)+5)
	queryParams = append(queryParams, extraQuery...)
	queryParams = append(queryParams,
		[2]string{"X-Amz-Algorithm", "AWS4-HMAC-SHA256"},
		[2]string{"X-Amz-Credential", c.accessKeyID + "/" + credentialScope},
		[2]string{"X-Amz-Date", amzDate},
		[2]string{"X-Amz-Expires", strconv.Itoa(expireSeconds)},
		[2]string{"X-Amz-SignedHeaders", signedHeaderList},
	)
	canonicalQuery := buildCanonicalQuery(queryParams)

	canonicalRequest := strings.Join([]string{
		method,
		canonicalURI,
		canonicalQuery,
		canonicalHeaders,
		signedHeaderList,
		unsignedPayload,
	}, "\n")

	signature := c.signCanonicalRequest(amzDate, dateStamp, credentialScope, canonicalRequest)

	finalURL := fmt.Sprintf(
		"%s://%s%s?%s&X-Amz-Signature=%s",
		c.endpointURL.Scheme,
		c.endpointURL.Host,
		canonicalURI,
		canonicalQuery,
		signature,
	)
	return finalURL, nil
}

func (c *R2Client) newSignedRequest(ctx context.Context, method string, objectKey string, extraHeaders [][2]string) (*http.Request, error) {
	now := c.nowFunc().UTC()
	amzDate := now.Format("20060102T150405Z")
	dateStamp := now.Format("20060102")
	credentialScope := fmt.Sprintf("%s/%s/%s/aws4_request", dateStamp, r2Region, r2Service)

	canonicalURI := c.canonicalPath(objectKey)
	headers := make([][2]string, 0, 3+len(extraHeaders))
	headers = append(headers,
		[2]string{"host", c.endpointURL.Host},
		[2]string{"x-amz-content-sha256", emptyBodySHA256},
		[2]string{"x-amz-date", amzDate},
	)
	headers = append(headers, extraHeaders...)

	canonicalHeaders, signedHeaderList := buildCanonicalHeaders(headers)

	canonicalRequest := strings.Join([]string{
		method,
		canonicalURI,
		"",
		canonicalHeaders,
		signedHeaderList,
		emptyBodySHA256,
	}, "\n")

	signature := c.signCanonicalRequest(amzDate, dateStamp, credentialScope, canonicalRequest)
	authHeader := fmt.Sprintf(
		"AWS4-HMAC-SHA256 Credential=%s/%s, SignedHeaders=%s, Signature=%s",
		c.accessKeyID,
		credentialScope,
		signedHeaderList,
		signature,
	)

	targetURL := fmt.Sprintf("%s://%s%s", c.endpointURL.Scheme, c.endpointURL.Host, canonicalURI)
	req, err := http.NewRequestWithContext(ctx, method, targetURL, nil)
	if err != nil {
		return nil, fmt.Errorf("create signed r2 request: %w", err)
	}
	req.Header.Set("X-Amz-Date", amzDate)
	req.Header.Set("X-Amz-Content-Sha256", emptyBodySHA256)
	for _, kv := range extraHeaders {
		req.Header.Set(kv[0], kv[1])
	}
	req.Header.Set("Authorization", authHeader)
	return req, nil
}

func parseTotalSizeFromResponse(resp *http.Response, fallbackLen int64) int64 {
	// Format: "bytes 0-15/153600"
	if contentRange := strings.TrimSpace(resp.Header.Get("Content-Range")); contentRange != "" {
		if _, totalPart, ok := strings.Cut(contentRange, "/"); ok {
			if parsed, err := strconv.ParseInt(strings.TrimSpace(totalPart), 10, 64); err == nil && parsed >= 0 {
				return parsed
			}
		}
	}
	if resp.ContentLength >= 0 {
		return resp.ContentLength
	}
	if rawLen := strings.TrimSpace(resp.Header.Get("Content-Length")); rawLen != "" {
		if parsed, err := strconv.ParseInt(rawLen, 10, 64); err == nil && parsed >= 0 {
			return parsed
		}
	}
	return fallbackLen
}

func (c *R2Client) canonicalPath(objectKey string) string {
	cleanKey := strings.TrimLeft(strings.TrimSpace(objectKey), "/")
	return "/" + awsURIEncode(c.bucketName, true) + "/" + awsURIEncode(cleanKey, false)
}

func (c *R2Client) signCanonicalRequest(amzDate, dateStamp, credentialScope, canonicalRequest string) string {
	reqHash := sha256Hex([]byte(canonicalRequest))
	stringToSign := strings.Join([]string{
		"AWS4-HMAC-SHA256",
		amzDate,
		credentialScope,
		reqHash,
	}, "\n")

	kDate := hmacSHA256([]byte("AWS4"+c.secretAccessKey), []byte(dateStamp))
	kRegion := hmacSHA256(kDate, []byte(r2Region))
	kService := hmacSHA256(kRegion, []byte(r2Service))
	kSigning := hmacSHA256(kService, []byte("aws4_request"))
	return hex.EncodeToString(hmacSHA256(kSigning, []byte(stringToSign)))
}

func buildCanonicalHeaders(headers [][2]string) (canonical string, signedList string) {
	sorted := make([][2]string, len(headers))
	for i, kv := range headers {
		sorted[i] = [2]string{strings.ToLower(strings.TrimSpace(kv[0])), strings.TrimSpace(kv[1])}
	}
	sort.Slice(sorted, func(i, j int) bool { return sorted[i][0] < sorted[j][0] })

	var b strings.Builder
	names := make([]string, 0, len(sorted))
	for _, kv := range sorted {
		b.WriteString(kv[0])
		b.WriteByte(':')
		b.WriteString(kv[1])
		b.WriteByte('\n')
		names = append(names, kv[0])
	}
	return b.String(), strings.Join(names, ";")
}

func buildCanonicalQuery(params [][2]string) string {
	encoded := make([][2]string, len(params))
	for i, kv := range params {
		encoded[i] = [2]string{awsURIEncode(kv[0], true), awsURIEncode(kv[1], true)}
	}
	sort.Slice(encoded, func(i, j int) bool {
		if encoded[i][0] == encoded[j][0] {
			return encoded[i][1] < encoded[j][1]
		}
		return encoded[i][0] < encoded[j][0]
	})

	parts := make([]string, len(encoded))
	for i, kv := range encoded {
		parts[i] = kv[0] + "=" + kv[1]
	}
	return strings.Join(parts, "&")
}

// awsURIEncode implements RFC 3986 percent-encoding required by AWS Signature V4 (space -> %20).
func awsURIEncode(input string, encodeSlash bool) string {
	var b strings.Builder
	for i := 0; i < len(input); i++ {
		ch := input[i]
		isUnreserved := (ch >= 'A' && ch <= 'Z') ||
			(ch >= 'a' && ch <= 'z') ||
			(ch >= '0' && ch <= '9') ||
			ch == '-' || ch == '_' || ch == '.' || ch == '~'
		if isUnreserved || (!encodeSlash && ch == '/') {
			b.WriteByte(ch)
		} else {
			fmt.Fprintf(&b, "%%%02X", ch)
		}
	}
	return b.String()
}

func sanitizeDispositionFilename(raw string) string {
	cleaned := strings.NewReplacer(`"`, "", `\`, "", "\r", "", "\n", "").Replace(strings.TrimSpace(raw))
	if cleaned == "" {
		return "document"
	}
	if len(cleaned) > 150 {
		cleaned = cleaned[:150]
	}
	return cleaned
}

func hmacSHA256(key, data []byte) []byte {
	mac := hmac.New(sha256.New, key)
	mac.Write(data)
	return mac.Sum(nil)
}

func sha256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}
