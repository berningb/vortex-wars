import { RegExpMatcher, englishDataset, englishRecommendedTransformers } from 'obscenity';

const matcher = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers
});

export function validateCommanderName(value) {
  const name = value.normalize('NFKC').trim().replace(/ +/g, ' ');
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} '_-]{1,19}$/u.test(name)) {
    return { error: 'Use 2 to 20 letters, numbers, spaces, apostrophes, dashes, or underscores.' };
  }
  if (matcher.hasMatch(name) || matcher.hasMatch(name.replace(/[ '_-]/g, ''))) {
    return { error: 'That name contains language we do not allow. Try another name.' };
  }
  return { name };
}
