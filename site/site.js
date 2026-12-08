// hero clock, the filling session folder, the click-to-load demo video, back to top

(() => {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pad = (n, w = 2) => String(n).padStart(w, '0');

  // the app window's timer counts up from 1:42:10, a photo every 5 s like the default speed
  const clocks = document.querySelectorAll('.appwin [data-clock]');
  const photos = document.querySelector('.appwin [data-photos]');
  if (clocks.length && !still) {
    let secs = 1 * 3600 + 42 * 60 + 10;
    setInterval(() => {
      secs += 1;
      const t = `${pad(Math.floor(secs / 3600))}:${pad(Math.floor(secs / 60) % 60)}:${pad(secs % 60)}`;
      clocks.forEach((el) => { el.textContent = t; });
      if (photos) photos.textContent = Math.floor(secs / 5).toLocaleString('en-US');
    }, 1000);
  }

  // session folder: one row per photo, a new one slides in every so often
  const list = document.querySelector('[data-frames]');
  if (list) {
    const count = document.querySelector('[data-frame-count]');
    const size = document.querySelector('[data-frame-size]');
    const start = 12 * 3600 + 51 * 60; // session started 12:51 PM
    let n = 1214;

    const row = (i) => {
      const el = document.createElement('div');
      el.className = 'frow';
      const t = start + i * 5;
      const h = Math.floor(t / 3600) % 12 || 12;
      // notes get longer as the session goes on, so later thumbnails have more lines
      const lines = 2 + (i % 4);
      el.innerHTML =
        `<span class="frow__thumb">${'<i></i>'.repeat(lines)}<b></b></span>` +
        `<span class="frow__name">frame_${pad(i, 6)}.jpg</span>` +
        `<span class="frow__time">${h}:${pad(Math.floor(t / 60) % 60)}:${pad(t % 60)} PM</span>` +
        `<span class="frow__size">${78 + ((i * 37) % 19)} KB</span>`;
      return el;
    };

    for (let i = n - 7; i <= n; i++) list.append(row(i));
    if (count) count.textContent = n.toLocaleString('en-US');
    if (size) size.textContent = `${Math.round(n * 0.085)} MB`;

    const tick = () => {
      n += 1;
      const el = row(n);
      el.classList.add('is-new');
      // list is pinned to the bottom: start one row low, then slide up into place
      list.append(el);
      list.classList.add('is-entering');
      void list.offsetHeight;
      list.classList.remove('is-entering');
      if (list.children.length > 9) list.firstElementChild.remove();
      if (count) count.textContent = n.toLocaleString('en-US');
      if (size) size.textContent = `${Math.round(n * 0.085)} MB`;
    };

    if (!still) {
      let timer = null;
      // only run while the folder is on screen
      new IntersectionObserver(([e]) => {
        if (e.isIntersecting && !timer) timer = setInterval(tick, 1400);
        if (!e.isIntersecting && timer) { clearInterval(timer); timer = null; }
      }).observe(list);
    }
  }

  // youtube only loads once someone presses play
  document.querySelectorAll('.video[data-yt]').forEach((box) => {
    const btn = box.querySelector('.video__play');
    btn?.addEventListener('click', () => {
      const frame = document.createElement('iframe');
      frame.src = `https://www.youtube-nocookie.com/embed/${box.dataset.yt}?autoplay=1&rel=0`;
      frame.title = 'LapseCam demo video';
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.allowFullscreen = true;
      box.replaceChildren(frame);
      frame.focus();
    });
  });

  document.querySelector('.back-to-top')?.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' });
    document.querySelector('.nav__logo')?.focus({ preventScroll: true });
  });
})();
