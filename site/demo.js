(() => {
  const select = value => document.querySelector(value);
  const root = document.documentElement;
  const theme = select('.theme');
  const system = matchMedia('(prefers-color-scheme: dark)');
  let manual = false;
  function appearance(dark) {
    root.dataset.theme = dark ? 'dark' : 'light';
    theme.setAttribute('aria-label', dark ? '切换为浅色外观' : '切换为深色外观');
  }
  appearance(system.matches);
  system.addEventListener('change', e => { if (!manual) appearance(e.matches); });
  theme.addEventListener('click', () => { manual = true; appearance(root.dataset.theme !== 'dark'); });

  const variants = JSON.parse(select('#variants').textContent);
  function showText(id, segments) {
    const nodes = segments.map(segment => {
      if (segment.type === 'e') return document.createTextNode(segment.text);
      const mark = document.createElement(segment.type === 'd' ? 'del' : 'ins');
      mark.textContent = segment.text;
      return mark;
    });
    select(id).replaceChildren(...nodes);
  }
  function showPair() {
    const index = Number(select('input[name=pair]:checked').value);
    const variant = variants[index];
    select('#edition').textContent = index === 0 ? 'B' : 'C';
    select('#line-number').textContent = variant.line;
    showText('#before', variant.before);
    showText('#after', variant.after);
  }
  select('.seg').addEventListener('change', showPair);
  showPair();
  function showSelection(collection) {
    const format = collection.querySelector('.format-picker input:checked');
    const active = document.getElementById('case-' + format.value);
    for (const panel of collection.querySelectorAll('.case-layout')) panel.hidden = panel !== active;
    const mode = active.querySelector('.modes input:checked');
    const shot = document.getElementById('shot-' + mode.value);
    const image = shot.querySelector('img');
    image.loading = 'eager';
    image.decoding = 'sync';
    for (const figure of active.querySelectorAll('.gallery figure')) figure.hidden = figure !== shot;
    collection.querySelector('.selection-status').textContent = shot.querySelector('.enlarge').dataset.title;
  }
  for (const collection of document.querySelectorAll('.collection')) {
    collection.addEventListener('change', () => showSelection(collection));
    showSelection(collection);
  }

  // A link from the release article can point straight to a view in a closed format tab.
  function showLinkedShot() {
    const shot = document.getElementById(location.hash.slice(1));
    if (!shot?.matches('.gallery figure')) return;
    const panel = shot.closest('.case-layout');
    const collection = panel.closest('.collection');
    collection.querySelector('input[aria-controls="' + panel.id + '"]').checked = true;
    panel.querySelector('input[aria-controls="' + shot.id + '"]').checked = true;
    showSelection(collection);
    panel.scrollIntoView({block:'start', behavior:'instant'});
  }
  window.addEventListener('hashchange', showLinkedShot);
  showLinkedShot();

  const viewer = select('#viewer');
  const full = select('#full-image');
  const media = viewer.querySelector('.dialog-media');
  const size = viewer.querySelector('.zoom-size');
  function setZoom(original) {
    viewer.classList.toggle('original-size', original);
    size.textContent = original ? '适应窗口' : '原始尺寸';
  }
  document.addEventListener('click', event => {
    const trigger = event.target.closest('.enlarge');
    if (!trigger) return;
    const image = trigger.querySelector('img');
    full.src = image.src;
    full.alt = image.alt;
    select('#view-title').textContent = trigger.dataset.title;
    const original = matchMedia('(max-width: 680px)').matches;
    setZoom(original);
    viewer.showModal();
    // On a small screen, open the part of the screenshot the visitor actually tapped.
    const area = image.getBoundingClientRect();
    const tappedImage = original && event.detail && event.target === image;
    const x = tappedImage ? (event.clientX - area.left) / area.width : 0;
    const y = tappedImage ? (event.clientY - area.top) / area.height : 0;
    media.scrollTo(x * media.scrollWidth - media.clientWidth / 2, y * media.scrollHeight - media.clientHeight / 2);
  });
  size.addEventListener('click', () => setZoom(!viewer.classList.contains('original-size')));
  viewer.querySelector('.close-view').addEventListener('click', () => viewer.close());
  viewer.addEventListener('click', event => {
    if (event.target !== viewer) return;
    const bounds = viewer.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom)
      viewer.close();
  });
})();
