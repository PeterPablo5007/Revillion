import { seasonConfig } from '../season.config.js';

export function mountAds(screen) {
  const { publisherId, homeFirst, homeSecond, results } = seasonConfig.ads ?? {};
  const slotIds = [homeFirst, homeSecond, results];
  if (location.protocol !== 'https:' || !/^ca-pub-\d{16}$/.test(publisherId ?? '') ||
      !slotIds.every(id => typeof id === 'string' && /^\d{10}$/.test(id)) ||
      new Set(slotIds).size !== slotIds.length) return;

  const placements = document.createElement('div');
  let scriptReady;
  const observer = new IntersectionObserver(entries => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      scriptReady ??= new Promise(resolve => {
        const script = document.createElement('script');
        script.async = true;
        script.crossOrigin = 'anonymous';
        script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + publisherId;
        script.addEventListener('load', () => resolve(true), { once: true });
        script.addEventListener('error', () => resolve(false), { once: true });
        document.head.append(script);
      });
      void scriptReady.then(loaded => {
        if (!loaded) {
          observer.disconnect();
          placements.remove();
          return;
        }
        if (!target.offsetWidth || target.querySelector('.adsbygoogle')) return;
        observer.unobserve(target);
        const ad = document.createElement('ins');
        ad.className = 'adsbygoogle';
        ad.style.display = 'block';
        ad.dataset.adClient = publisherId;
        ad.dataset.adSlot = target.dataset.slot;
        ad.dataset.adFormat = 'horizontal';
        ad.dataset.fullWidthResponsive = 'false';
        target.append(ad);
        try {
          (window.adsbygoogle ??= []).push({});
        } catch {
          target.remove();
        }
      });
    }
  });

  for (const [view, ids] of [['home', [homeFirst, homeSecond]], ['results', [results]]]) {
    const group = document.createElement('aside');
    group.className = 'ad-group';
    group.dataset.adView = view;
    group.setAttribute('aria-label', 'Advertisements');
    for (const id of ids) {
      const placement = document.createElement('div');
      placement.className = 'ad-placement';
      placement.dataset.slot = id;
      const label = document.createElement('small');
      label.textContent = 'Advertisements';
      placement.append(label);
      group.append(placement);
      observer.observe(placement);
    }
    placements.append(group);
  }
  screen.after(placements);
}
