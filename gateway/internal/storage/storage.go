package storage

import (
	"bytes"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

var (
	ErrUnsupportedMIME = errors.New("unsupported media type")
	ErrFileTooLarge    = errors.New("file exceeds maximum allowed size")
	ErrInvalidFileID   = errors.New("invalid file identifier")
	ErrPathTraversal   = errors.New("path escapes storage root")
	validFileIDPattern = regexp.MustCompile(`^[a-f0-9]{32}\.(jpg|png|mp4|webm)$`)
)

type SavedFile struct {
	ID        string
	Path      string
	MimeType  string
	SizeBytes int64
}

type LocalStorage struct {
	baseDir  string
	maxBytes int64
}

func NewLocalStorage(baseDir string, maxBytes int64) (*LocalStorage, error) {
	absBase, err := filepath.Abs(filepath.Clean(baseDir))
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(absBase, 0o750); err != nil {
		return nil, err
	}
	return &LocalStorage{
		baseDir:  absBase,
		maxBytes: maxBytes,
	}, nil
}

func DetectAllowedMIME(header []byte) (string, string, error) {
	if len(header) >= 3 && header[0] == 0xff && header[1] == 0xd8 && header[2] == 0xff {
		return "image/jpeg", ".jpg", nil
	}
	pngSig := []byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a}
	if len(header) >= 8 && bytes.Equal(header[:8], pngSig) {
		return "image/png", ".png", nil
	}
	webmSig := []byte{0x1a, 0x45, 0xdf, 0xa3}
	if len(header) >= 4 && bytes.Equal(header[:4], webmSig) {
		return "video/webm", ".webm", nil
	}
	if len(header) >= 12 && string(header[4:8]) == "ftyp" {
		return "video/mp4", ".mp4", nil
	}
	detected := http.DetectContentType(header)
	switch detected {
	case "image/jpeg":
		return "image/jpeg", ".jpg", nil
	case "image/png":
		return "image/png", ".png", nil
	default:
		return "", "", ErrUnsupportedMIME
	}
}

func (s *LocalStorage) Save(r io.Reader) (SavedFile, error) {
	sniff := make([]byte, 512)
	n, err := io.ReadFull(r, sniff)
	if err != nil && !errors.Is(err, io.EOF) && !errors.Is(err, io.ErrUnexpectedEOF) {
		return SavedFile{}, err
	}
	header := sniff[:n]
	mimeType, ext, err := DetectAllowedMIME(header)
	if err != nil {
		return SavedFile{}, err
	}

	rawID, err := generateID()
	if err != nil {
		return SavedFile{}, err
	}
	fileID := rawID + ext
	targetPath, err := s.ResolvePath(fileID)
	if err != nil {
		return SavedFile{}, err
	}

	out, err := os.OpenFile(targetPath, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o640)
	if err != nil {
		return SavedFile{}, err
	}
	cleanup := true
	defer func() {
		_ = out.Close()
		if cleanup {
			_ = os.Remove(targetPath)
		}
	}()

	writtenHead, err := out.Write(header)
	if err != nil {
		return SavedFile{}, err
	}
	remaining := s.maxBytes - int64(writtenHead)
	if remaining < 0 {
		return SavedFile{}, ErrFileTooLarge
	}

	limited := io.LimitReader(r, remaining+1)
	writtenTail, err := io.Copy(out, limited)
	if err != nil {
		return SavedFile{}, err
	}
	total := int64(writtenHead) + writtenTail
	if total > s.maxBytes {
		return SavedFile{}, ErrFileTooLarge
	}

	cleanup = false
	return SavedFile{
		ID:        fileID,
		Path:      targetPath,
		MimeType:  mimeType,
		SizeBytes: total,
	}, nil
}

func (s *LocalStorage) ResolvePath(fileID string) (string, error) {
	cleanID := filepath.Base(fileID)
	if cleanID != fileID || !validFileIDPattern.MatchString(cleanID) {
		return "", ErrInvalidFileID
	}
	joined := filepath.Clean(filepath.Join(s.baseDir, cleanID))
	absTarget, err := filepath.Abs(joined)
	if err != nil {
		return "", err
	}
	prefix := s.baseDir + string(os.PathSeparator)
	if !strings.HasPrefix(absTarget, prefix) {
		return "", ErrPathTraversal
	}
	return absTarget, nil
}

func (s *LocalStorage) Delete(fileID string) error {
	target, err := s.ResolvePath(fileID)
	if err != nil {
		return err
	}
	err = os.Remove(target)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

func generateID() (string, error) {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return "", fmt.Errorf("failed generating file id: %w", err)
	}
	return hex.EncodeToString(buf), nil
}
