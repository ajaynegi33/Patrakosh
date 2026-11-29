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

func TestR2PresignPutAndGetSigV4Format(t *testing.T) {
	client, err := NewR2Client("acct123", "patrakosh-documents", "AKIA_TEST", "SECRET_TEST")
	if err != nil {
		t.Fatalf("NewR2Client failed: %v", err)
	}
	fixedNow := time.Date(2026, 11, 29, 10, 0, 0, 0, time.UTC)
	client.nowFunc = func() time.Time { return fixedNow }

	key, err := BuildContentAddressedKey(strings.Repeat("a", 64), "image/webp")
	if err != nil || key != "blobs/"+strings.Repeat("a", 64)+".webp" {
		t.Fatalf("unexpected content-addressed key: %q err=%v", key, err)
	}

	putURL, err := client.PresignPut(key, "image/webp", PresignedURLTTL)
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
		qPut.Get("X-Amz-SignedHeaders") != "content-type;host" ||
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

func TestR2SignedHeadAndDeleteAgainstMockTransport(t *testing.T) {
	var seenAuthHeader string
	var seenMethod string

	client, err := NewR2ClientWithEndpoint("https://mock.r2.local", "patrakosh-documents", "AKIA_TEST", "SECRET_TEST")
	if err != nil {
		t.Fatalf("NewR2ClientWithEndpoint failed: %v", err)
	}
	client.httpClient = &http.Client{
		Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
			seenAuthHeader = r.Header.Get("Authorization")
			seenMethod = r.Method
			switch r.Method {
			case http.MethodHead:
				if strings.HasSuffix(r.URL.Path, "missing.webp") {
					return &http.Response{StatusCode: http.StatusNotFound, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(""))}, nil
				}
				h := make(http.Header)
				h.Set("Content-Length", "153600")
				return &http.Response{StatusCode: http.StatusOK, ContentLength: 153600, Header: h, Body: io.NopCloser(strings.NewReader(""))}, nil
			case http.MethodDelete:
				return &http.Response{StatusCode: http.StatusNoContent, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(""))}, nil
			default:
				return &http.Response{StatusCode: http.StatusMethodNotAllowed, Header: make(http.Header), Body: io.NopCloser(strings.NewReader(""))}, nil
			}
		}),
	}

	size, exists, err := client.HeadObject(context.Background(), "blobs/test.webp")
	if err != nil || !exists || size != 153600 {
		t.Fatalf("expected exists=true size=153600, got exists=%v size=%d err=%v", exists, size, err)
	}
	if seenMethod != http.MethodHead || !strings.HasPrefix(seenAuthHeader, "AWS4-HMAC-SHA256 Credential=AKIA_TEST/") {
		t.Fatalf("unexpected signed HEAD header: method=%s auth=%q", seenMethod, seenAuthHeader)
	}

	_, missingExists, err := client.HeadObject(context.Background(), "blobs/missing.webp")
	if err != nil || missingExists {
		t.Fatalf("expected missing object to return exists=false, got exists=%v err=%v", missingExists, err)
	}

	if err := client.DeleteObject(context.Background(), "blobs/test.webp"); err != nil {
		t.Fatalf("DeleteObject failed: %v", err)
	}
	if seenMethod != http.MethodDelete {
		t.Fatalf("expected DELETE method, got %s", seenMethod)
	}
}
