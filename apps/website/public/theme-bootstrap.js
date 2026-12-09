// Applies the visitor's theme before first paint so the dark/light choice does
// not flash on server-rendered pages. Loaded via next/script with
// strategy="beforeInteractive" from the root layout — Next injects it into the
// initial HTML so it runs before hydration and before any page content renders.
//
// Light is the default. Only an explicit press of the header toggle is stored,
// under `theme-choice`. The old `theme` key is deliberately ignored: the header
// used to write it on every visit, so it says "dark" for everyone who ever
// came by, not for people who chose dark.
try {
  var t = localStorage.getItem('theme-choice') === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', t);
} catch (e) {
  document.documentElement.setAttribute('data-theme', 'light');
}
