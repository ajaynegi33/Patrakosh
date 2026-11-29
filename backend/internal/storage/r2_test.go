package storage

import (
	"context"
	"io"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func TestR2PresignPutLocksContentLengthAndGetSigV4Format(t *testing.T) {
	client, err := NewR2Client("acct123", "patrakosh-documents", "AKIA_TEST", "SECRET_TEST")
	if err != nil {
		t.Fatalf("NewR2Client failed: %v", err)
	}
	fixedNow := time.Date(2026, 11, 29, 10, 0, 0, 0, time.UTC)
	client.nowFunc = func() time.Time { return fixedNow }

	key, err := GenerateUniqueObjectKey("image/webp")
	if err != nil || !strings.HasPrefix(key, "documents/") || !strings.HasSuffix(key, ".webp") {
		t.Fatalf("unexpected UUID key: %q err=%v", key, err)
	}

	putURL, err := client.PresignPut(key, "image/webp", 153600, PresignedURLTTL)
	if err != nil {
		t.Fatalf("PresignPut failed: %v", err)
	}
	parsedPut, err := url.Parse(putURL)
	if err != nil {
		t.Fatalf("parse presigned PUT URL: %v", err)
	}
	if parsedPut.Host != "acct123.r2.cloudflarestorage.com" {
		t.Fatalf("unexpected host: %s", parsedPut.Host)
	}
	qPut := parsedPut.Query()
	if qPut.Get("X-Amz-Algorithm") != "AWS4-HMAC-SHA256" ||
		qPut.Get("X-Amz-Credential") != "AKIA_TEST/20261129/auto/s3/aws4_request" ||
		qPut.Get("X-Amz-Expires") != "300" ||
		qPut.Get("X-Amz-SignedHeaders") != "content-length;content-type;host" ||
		len(qPut.Get("X-Amz-Signature")) != 64 {
		t.Fatalf("unexpected presigned PUT query params: %v", qPut)
	}

	getURL, err := client.PresignGet(key, "Swift RC Front.webp", true, PresignedURLTTL)
	if err != nil {
		t.Fatalf("PresignGet failed: %v", err)
	}
	if strings.Contains(getURL, "+") {
		t.Fatalf("SigV4 query string must encode spaces as %%20, not '+': %s", getURL)
	}
	parsedGet, _ := url.Parse(getURL)
	qGet := parsedGet.Query()
	if qGet.Get("response-content-disposition") != `inline; filename="Swift RC Front.webp"` {
		t.Fatalf("unexpected content-disposition param: %q", qGet.Get("response-content-disposition"))
	}
}

func TestR2InspectObjectHeaderRangeAndDelete(t *testing.T) {
	var seenAuthHeader string
	var seenRangeHeader string
	var seenMethod string

	client, err := NewR2ClientWithEndpoint("https://mock.r2.local", "patrakosh-documents", "AKIA_TEST", "SECRET_TEST")
	if err != nil {
		t.Fatalf("NewR2ClientWithEndpoint failed: %v", err)
	}
	client.httpClient = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			seenAuthHeader = r.Header.Get("Authorization")
			seenRangeHeader = r.Header.Get("Range")
			seenMethod = r.Method
			switch r.Method {
			case http.MethodGet:
				if strings.HasSuffix(r.URL.Path, "missing.webp") {
					return &http.Response{StatusCode: http.StatusNotFound, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(""))}, nil
				}
				h := make(http.Header)
				h.Set("Content-Range", "bytes 0-15/153600")
				webpHeader := "RIFF\x00\x00\x00\x00WEBPVP8 "
				return &http.Response{
					StatusCode:    http.StatusPartialContent,
					ContentLength: int64(len(webpHeader)),
					Header:        h,
					Body:          io.NopCloser(strings.NewReader(webpHeader)),
				}, nil
			case http.MethodDelete:
				return &http.Response{StatusCode: http.StatusNoContent, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(""))}, nil
			default:
				return &http.Response{StatusCode: http.StatusMethodNotAllowed, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(""))}, nil
			}
		}),
	}

	headerBytes, totalSize, exists, err := client.InspectObjectHeader(context.Background(), "documents/test.webp")
	if err != nil || !exists || totalSize != 153600 || !VerifyMagicBytes("image/webp", headerBytes) {
		t.Fatalf("unexpected inspect result: exists=%v totalSize=%d magicOK=%v err=%v", exists, totalSize, VerifyMagicBytes("image/webp", headerBytes), err)
	}
	if seenMethod != http.MethodGet || seenRangeHeader != "bytes=0-15" || !strings.Contains(seenAuthHeader, "SignedHeaders=host;range;x-amz-content-sha256;x-amz-date") {
		t.Fatalf("unexpected signed Range GET headers: method=%s range=%q auth=%q", seenMethod, seenRangeHeader, seenAuthHeader)
	}

	_, _, missingExists, err := client.InspectObjectHeader(context.Background(), "documents/missing.webp")
	if err != nil || missingExists {
		t.Fatalf("expected missing object exists=false, got exists=%v err=%v", missingExists, err)
	}

	if err := client.DeleteObject(context.Background(), "documents/test.webp"); err != nil {
		t.Fatalf("DeleteObject failed: %v", err)
	}
	if seenMethod != http.MethodDelete {
		t.Fatalf("expected DELETE method, got %s", seenMethod)
	}
}
