export function asksAboutElementarySchool(prompt) {
  return /\b(?:elementary|kindergarten)\b|\b(?:first|second|third|fourth|fifth|[1-5](?:st|nd|rd|th))[-\s]+(?:through\s+\w+\s+)?grades?\b|\bgrades?\s+[1-5]\b/i.test(prompt);
}
