/** Learning content for the Learn page. Descriptions are written for a person looking at their own hand. */
export interface Letter {
  letter: string;
  how: string;
  /** Letters that look similar, so learners know what to compare against. */
  similar?: string[];
  /** J and Z are drawn in the air, so the camera coach (which reads one still frame) can't check them. */
  motion?: boolean;
}

export const LETTERS: Letter[] = [
  { letter: "A", how: "Make a fist with your thumb resting against the side of your index finger, pointing up.", similar: ["S", "T", "E"] },
  { letter: "B", how: "Hold your fingers straight up and together, with your thumb folded across your palm." },
  { letter: "C", how: "Curve your fingers and thumb into the shape of the letter C." , similar: ["O"] },
  { letter: "D", how: "Point your index finger up. Curl your other fingers down to touch your thumb, making a small circle.", similar: ["F"] },
  { letter: "E", how: "Curl all four fingers down so the tips rest on your thumb, like a claw closing.", similar: ["A", "S", "T"] },
  { letter: "F", how: "Touch your thumb and index finger together in a circle. Keep the other three fingers up and spread.", similar: ["D"] },
  { letter: "G", how: "Turn your hand sideways. Point your index finger and thumb forward, parallel, with the other fingers curled.", similar: ["H"] },
  { letter: "H", how: "Turn your hand sideways. Point your index and middle fingers forward together, with the other fingers curled.", similar: ["G"] },
  { letter: "I", how: "Make a fist and raise your little finger.", similar: ["Y"] },
  { letter: "J", how: "Make the I handshape, then draw the letter J in the air with your little finger.", motion: true },
  { letter: "K", how: "Raise your index and middle fingers apart, and press your thumb against the base of your middle finger.", similar: ["P", "V"] },
  { letter: "L", how: "Extend your thumb and index finger to form an L. Curl your other fingers." },
  { letter: "M", how: "Fold your thumb under your first three fingers (index, middle and ring) and tuck your little finger.", similar: ["N", "S", "T"] },
  { letter: "N", how: "Fold your thumb under your first two fingers (index and middle).", similar: ["M", "S", "T"] },
  { letter: "O", how: "Curve all your fingertips to touch your thumb, forming an O.", similar: ["C"] },
  { letter: "P", how: "Make the K handshape, then point your hand downward.", similar: ["K", "Q"] },
  { letter: "Q", how: "Make the G handshape, then point your hand downward.", similar: ["G", "P"] },
  { letter: "R", how: "Cross your middle finger over your index finger. Curl your other fingers.", similar: ["U", "V"] },
  { letter: "S", how: "Make a fist with your thumb wrapped across the front of your fingers.", similar: ["A", "E", "T"] },
  { letter: "T", how: "Make a fist and tuck your thumb between your index and middle fingers.", similar: ["A", "S", "N", "M"] },
  { letter: "U", how: "Hold your index and middle fingers up and together. Curl your other fingers under your thumb.", similar: ["V", "R"] },
  { letter: "V", how: "Hold your index and middle fingers up and spread apart in a V.", similar: ["U", "K"] },
  { letter: "W", how: "Hold your index, middle and ring fingers up and spread. Your thumb holds your little finger down." },
  { letter: "X", how: "Make a fist and bend your index finger into a hook." },
  { letter: "Y", how: "Extend your thumb and little finger and curl the rest.", similar: ["I"] },
  { letter: "Z", how: "Draw the letter Z in the air with your index finger.", motion: true },
];

/** Practice letters: everything the camera can check. */
export const PRACTICE_LETTERS = LETTERS.filter((l) => !l.motion).map((l) => l.letter);

/** Short words for the spelling challenge: no J or Z, ordered easy to hard. "HELLO" needs a double L. */
export const PRACTICE_WORDS = ["CAT", "DOG", "SUN", "BOOK", "LEARN", "HELLO"];

export interface CommonSign { word: string; how: string }

/** Everyday whole-word signs supported by the live word-gesture recognizer (1-hand and 2-hand). */
export const COMMON_SIGNS: CommonSign[] = [
  { word: "Hello", how: "Touch your flat hand to your forehead near the temple, like a relaxed salute, and move it outward." },
  { word: "Thank you", how: "Touch your fingertips to your chin, then move your hand forward and slightly down toward the person." },
  { word: "Please", how: "Rub your flat hand in a circle on your chest." },
  { word: "Sorry", how: "Make a fist (the A handshape) and rub it in a circle on your chest." },
  { word: "Yes", how: "Make a fist and nod it up and down, like a head nodding." },
  { word: "No", how: "Tap your index and middle fingers against your thumb, like a mouth closing." },
  { word: "Help", how: "Rest a fist with the thumb up on your flat palm, then lift both hands together." },
  { word: "I love you", how: "Extend your thumb, index finger and little finger at once, holding your middle and ring fingers down." },
  { word: "Stop", how: "Hold one flat palm steady and chop the edge of your other flat hand down onto it." },
  { word: "More", how: "Pinch the fingertips of both hands together and tap your hands together repeatedly." },
  { word: "All done", how: "Hold both open hands near your chest and sweep them outward apart." },
  { word: "Understand", how: "Hold a fist near your forehead and flick your index finger straight up." },
  { word: "Water", how: "Make a W handshape (three middle fingers up) and tap your chin." },
];

/** Where the hand drawing for a letter lives. `dark` is the lighter-lined copy for dark backgrounds. */
export const letterImage = (letter: string, dark = false) => `/asl/${dark ? "dark/" : ""}${letter.toLowerCase()}.svg`;

/**
 * J and Z are drawn in the air. The drawings already show an arrow; these are the same strokes as paths, in the
 * drawing's own coordinates, so an animated line can trace the movement over the picture.
 */
export const MOTION_TRACES: Record<string, { w: number; h: number; d: string }> = {
  J: { w: 465.875, h: 432.78, d: "M 30 128 L 29 290 C 29 336 64 354 108 348 C 130 342 142 320 146 290" },
  Z: { w: 367.757, h: 561.5, d: "M 20 33 L 168 34 L 24 120 L 160 126" },
};

/** A search link. We link to search results instead of embedding one video, so there is always something to watch. */
export const videoSearchUrl = (query: string) => `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
