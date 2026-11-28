package migrations

import "embed"

// Files embeds all ordered SQL migrations into the Go binary (zero external migration CLI needed).
//
//go:embed *.sql
var Files embed.FS
