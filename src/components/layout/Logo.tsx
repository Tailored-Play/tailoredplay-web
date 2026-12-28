/**
 * The Tailored Games mark, a needle and thread that draw a T over a spool, with
 * a play button where the other brand has a game pad. The needle changes with the theme.
 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="20 -4 536 484" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="logo-thread" gradientUnits="userSpaceOnUse" x1="30" y1="430" x2="530" y2="20">
          <stop stopColor="#c07f0c" />
          <stop offset="1" stopColor="#f5b81f" />
        </linearGradient>
        <linearGradient id="logo-teal" gradientUnits="userSpaceOnUse" x1="0" y1="134" x2="0" y2="370">
          <stop stopColor="#2cc4bd" />
          <stop offset="1" stopColor="#14737a" />
        </linearGradient>
      </defs>
      <path
        fill="url(#logo-teal)"
        d="M159 248C162 200 190 150 230 140L178 263ZM303 134H316C300 170 290 240 279 285 268 255 266 215 275 185ZM355 134H388C360 150 345 165 334 186 338 168 345 150 355 134ZM263 210C257 240 262 275 273 299L263 316C250 290 243 270 243 248ZM235 264C237 290 245 310 256 326L244 340 215 300ZM317 275C320 295 330 315 340 330 327 318 317 305 312 293ZM307 308C325 335 355 360 388 370H365C340 362 315 345 300 323ZM294 333C305 350 325 363 342 370H325C305 365 295 355 286 344ZM279 353C288 362 297 368 306 371 290 372 277 372 268 364Z"
      />
      <g fill="url(#logo-thread)" stroke="url(#logo-thread)" strokeWidth="5" strokeLinejoin="round">
        <path d="M276 45C200 27 130 37 95 78 60 120 72 185 130 190 88 180 70 130 100 93 130 55 195 42 271 57Z" />
        <path d="M174 274C130 232 85 230 55 255 15 290 20 345 60 375 80 390 103 396 124 398L129 384C95 380 65 365 50 335 35 305 45 270 75 257 105 245 135 256 168 287Z" />
        <path d="M209 312C240 345 265 380 310 407 345 428 385 430 425 397 400 435 350 445 300 420 262 400 235 365 202 324Z" />
        <path d="M353 93C325 125 312 160 306 205 300 250 296 290 270 330 245 362 205 382 168 385L161 399C215 395 262 372 285 335 310 295 312 250 318 205 324 165 340 125 368 96Z" />
        <path d="M306 52C360 68 420 92 465 87 520 82 535 45 505 29 475 15 430 40 393 68L378 64C420 28 470 5 505 16 540 28 545 75 500 93 450 112 380 87 300 64Z" />
      </g>
      <path fill="var(--needle)" d="M104 474 262 100C285 40 305 5 325 3L320 21C305 22 280 75 280 104L279 112Z" />
      <path fill="var(--needle-shade)" d="M104 474 279 112C290 110 298 95 304 76L315 80C300 110 290 125 280 150ZM325 3C340 5 336 32 329 50L319 46C323 32 322 23 320 21Z" />
      <ellipse cx="440" cy="252" rx="110" ry="118" fill="url(#logo-teal)" />
      <ellipse cx="440" cy="252" rx="80" ry="86" fill="#14183d" stroke="#5fe3db" strokeWidth="6" />
      <path d="M416 206v92l72-46z" fill="#ffc629" stroke="#ffc629" strokeWidth="14" strokeLinejoin="round" />
    </svg>
  );
}
