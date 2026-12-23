// Runs before the first paint: if the opening is about to play, start on its dark ground instead of flashing the page.
try { if (sessionStorage.getItem('ataraxa-intro') !== '1' && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.documentElement.classList.add('intro-on'); } catch (e) { /* storage off: no opening */ }
