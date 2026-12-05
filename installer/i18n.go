package main

import "strings"

// The window is translated in the page itself (ui/lang/<code>.json); the program only picks the
// starting language from the system.
var langCodes = []string{"en", "pl", "de", "fr", "es", "it", "pt", "ru", "uk", "tr", "ja", "zh"}

func loadDicts() {}

func matchLang(tag string) string {
	t := strings.ToLower(strings.ReplaceAll(tag, "_", "-"))
	if i := strings.IndexAny(t, ".-@"); i >= 0 {
		t = t[:i]
	}
	for _, c := range langCodes {
		if c == t {
			return c
		}
	}
	return "en"
}
