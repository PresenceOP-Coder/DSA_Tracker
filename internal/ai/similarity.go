package ai

import (
	"encoding/binary"
	"hash/fnv"
	"math"
	"strings"
	"unicode"
)

const EmbedDim = 256

var stopWords = map[string]bool{
	"the": true, "and": true, "for": true, "with": true, "that": true,
	"this": true, "from": true, "when": true, "into": true, "was": true,
	"were": true, "are": true, "not": true, "but": true, "have": true,
	"had": true, "use": true, "used": true, "using": true,
}

func tokenize(text string) []string {
	cleaned := strings.Map(func(r rune) rune {
		if unicode.IsLetter(r) || unicode.IsDigit(r) || r == '+' || r == '_' {
			return unicode.ToLower(r)
		}
		return ' '
	}, text)
	raw := strings.Fields(cleaned)
	out := make([]string, 0, len(raw))
	for _, w := range raw {
		if len(w) <= 1 || stopWords[w] {
			continue
		}
		out = append(out, w)
	}
	return out
}

// EmbedText creates an L2-normalized feature-hashed unigram+bigram vector.
func EmbedText(parts ...string) []float32 {
	vec := make([]float32, EmbedDim)
	tokens := tokenize(strings.Join(parts, " "))
	if len(tokens) == 0 {
		return vec
	}

	addFeature := func(feat string, weight float64) {
		h := fnv.New32a()
		_, _ = h.Write([]byte(feat))
		sum := h.Sum32()
		idx := int(sum % EmbedDim)
		sign := 1.0
		if (sum>>31)&1 == 1 {
			sign = -1.0
		}
		vec[idx] += float32(sign * weight)
	}

	for i, tok := range tokens {
		addFeature("u:"+tok, 1.0)
		if i+1 < len(tokens) {
			addFeature("b:"+tok+"_"+tokens[i+1], 1.25)
		}
	}

	var normSq float64
	for _, v := range vec {
		normSq += float64(v) * float64(v)
	}
	if normSq == 0 {
		return vec
	}
	invNorm := float32(1.0 / math.Sqrt(normSq))
	for i := range vec {
		vec[i] *= invNorm
	}
	return vec
}

func EncodeVector(vec []float32) []byte {
	buf := make([]byte, len(vec)*4)
	for i, v := range vec {
		binary.LittleEndian.PutUint32(buf[i*4:], math.Float32bits(v))
	}
	return buf
}

func DecodeVector(blob []byte) []float32 {
	if len(blob)%4 != 0 {
		return nil
	}
	n := len(blob) / 4
	vec := make([]float32, n)
	for i := 0; i < n; i++ {
		bits := binary.LittleEndian.Uint32(blob[i*4:])
		vec[i] = math.Float32frombits(bits)
	}
	return vec
}

func CosineSimilarity(a, b []float32) float64 {
	if len(a) == 0 || len(a) != len(b) {
		return 0
	}
	var dot float64
	for i := range a {
		dot += float64(a[i]) * float64(b[i])
	}
	if dot < 0 {
		return 0
	}
	if dot > 1 {
		return 1
	}
	return dot
}
