// voices.js — the people it can sound like: Kyutai's ready-made voices for
// Pocket TTS (English 2026-04, CC BY 4.0), one small file each.
const FROM = 'https://huggingface.co/kyutai/pocket-tts-without-voice-cloning/resolve/0fc18535ef60b43603130f82832a2b6dbbe6b04b/languages/english_2026-04/embeddings/';
const of = (file, bytes, sha256) => ({ name: 'The person it sounds like', url: `${FROM}${file}.safetensors`, sha256, bytes, kind: 'data' });
export const VOICES = {
  alba: of('alba', 6244152, '1b704240aa9da36ab32ac05c46a8a9172031c82bc07dbab9df834f0063b24985'),
  anna: of('anna', 7620408, '92f4b37a71003bedbae4d61521fd0102120b72c779e76d968a366b815a806b48'),
  azelma: of('azelma', 7178040, 'fc41bb9f6f2c692b17d30cf819f7c3a83dd1d70b1effc6728f77527d69941802'),
  bill_boerst: of('bill_boerst', 6539064, '8c3ebe6255b731079e91ce89fc2f660003d05ba3617fb999643c7a3b19828ec0'),
  caro_davy: of('caro_davy', 5064504, 'e78ef6120dd1f6f15541effbce5cc89d7daa67ad1ccedde946df11b456f5cf11'),
  charles: of('charles', 6195000, '15a6ff153b201b064a12690c35645e2b2d498ad16bd558d4430471b9484a6691'),
  cosette: of('cosette', 6244152, 'bfb41910c32bb4e8a3d9e4d9583515f97ff427b7b955fc4ae46e6157910c6d72'),
  eponine: of('eponine', 6932280, 'a132818b4e12e26338b54f388422d13d33d35c37848e92d0d53930707d57a8bd'),
  eve: of('eve', 6145848, '3f4bf7f75c51588dfd8b4f16ba69bdb0edf41f13e33486bcfb653461343b8342'),
  fantine: of('fantine', 6440760, '8fcf73ceef62f2bc37a1d5e35b9262f4151984bbd400ff1384a68244e6375a4e'),
  george: of('george', 5900088, '8e512e6a701bdb870dcbd5964ed9440b6eba946a2fb65f177e97df5cb44dda90'),
  jane: of('jane', 7325496, 'cfe5171ac25870212b49c935b6048507167e2462e8620a5d74f1113404d0131e'),
  javert: of('javert', 6145848, '729e20a1c9b878805c092732c8a1717abbd5bb1963fee2e193ab47812d728bea'),
  jean: of('jean', 6096696, '78c958982cc25035b8345435b497c4ee936dcff6a0a1e1af22c33cffe85c6b50'),
  marius: of('marius', 6244152, 'e919b89ed4f621728f925071b9a26f249dc716fe5b795df4c4e99d2fe1a3d8de'),
  mary: of('mary', 5949240, 'b9f9110fc47d391d3de0797d47794151c9998fdbed204c1d44f701f675206c61'),
  michael: of('michael', 7128888, 'db5d634880c32f1865d3322471c5ba577dacc34be4b6337e923ef2888c311a4c'),
  paul: of('paul', 6833976, '2921c95af310a22a3e1932f43667a7fdcc7cfcb8ad77f47dcc618fd78c01608b'),
  peter_yearsley: of('peter_yearsley', 3639088, 'f7bd3195f441dc6271ef21d6ac9b39bab0348ba5f125643f5df85dfb306eb065'),
  stuart_bell: of('stuart_bell', 5064504, '23dcab1ec99aa4553b38423ea2d97c1a602d349f394bed8ad592ca057ad85d8d'),
  vera: of('vera', 6686520, '38e4a2417edf921447b31cca52cd3d4156bd6125c4f7f56336aa86ff1229e8ae'),
};
