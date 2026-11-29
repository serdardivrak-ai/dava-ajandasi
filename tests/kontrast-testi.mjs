// Kontrast testi: her iki temada, her sekmede ve açılır pencerelerde
// görünür metin öğelerinin WCAG kontrast oranını ölçer.
// Çalıştırma: node tests/kontrast-testi.mjs
import { chromium } from 'playwright';
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const kok = join(dirname(fileURLToPath(import.meta.url)), '..');
const tarayici = await chromium.launch();
const sayfa = await tarayici.newPage();
await sayfa.goto(pathToFileURL(join(kok, 'index.html')).href);

const tarama = async (tema) => {
  await sayfa.evaluate((t) => {
    const r = document.documentElement;
    if (t === 'dark') { r.setAttribute('data-theme', 'dark'); }
    else { r.setAttribute('data-theme', 'light'); }
  }, tema);
  // küçük bekleme
  await sayfa.waitForTimeout(50);

  const gorunumler = ['ozet', 'takvim', 'davalar', 'muvekkiller', 'notlar', 'sureler', 'veri', 'botlar'];
  const ihlaller = [];
  for (const v of gorunumler) {
    await sayfa.evaluate((view) => {
      const b = document.querySelector(`nav button[data-v="${view}"]`);
      if (b) b.click();
    }, v);
    await sayfa.waitForTimeout(80);
    const bulunan = await sayfa.evaluate(() => {
      function hexRgb(hex) {
        const h = String(hex || '').trim().toUpperCase().replace('#', '');
        if (!/^[0-9A-F]{6}$/.test(h)) return null;
        return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
      }
      function rgbLum(r, g, b) {
        const f = (v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      }
      function contrast(hexA, hexB) {
        const a = hexRgb(hexA); const b = hexRgb(hexB);
        if (!a || !b) return null;
        const l1 = rgbLum(a[0], a[1], a[2]); const l2 = rgbLum(b[0], b[1], b[2]);
        const hi = Math.max(l1, l2); const lo = Math.min(l1, l2);
        return (hi + 0.05) / (lo + 0.05);
      }
      function parseColor(c) {
        // returns hex or null if transparent
        c = (c || '').trim();
        if (c === '' || c === 'transparent' || c === 'rgba(0, 0, 0, 0)') return null;
        let m = c.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);
        if (m) {
          const h = (x) => Number(x).toString(16).padStart(2, '0');
          return '#' + h(m[1]) + h(m[2]) + h(m[3]);
        }
        m = c.match(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/);
        if (m) {
          const alpha = parseFloat(m[4]);
          if (alpha < 1) return null; // treat as transparent for nearest-bg walk
          const h = (x) => Number(x).toString(16).padStart(2, '0');
          return '#' + h(m[1]) + h(m[2]) + h(m[3]);
        }
        if (/^#[0-9a-f]{6}$/i.test(c)) return c.toUpperCase();
        return null;
      }
      function nearestBg(el) {
        let cur = el;
        while (cur && cur !== document.documentElement) {
          const cs = getComputedStyle(cur);
          const bg = parseColor(cs.backgroundColor);
          if (bg) return bg;
          cur = cur.parentElement;
        }
        // body/html
        const bs = getComputedStyle(document.body).backgroundColor;
        const hb = parseColor(bs);
        if (hb) return hb;
        return getComputedStyle(document.documentElement).backgroundColor && parseColor(getComputedStyle(document.documentElement).backgroundColor) || '#FFFFFF';
      }
      const sonuc = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      const seen = new Set();
      let node;
      while ((node = walker.nextNode())) {
        const txt = node.nodeValue.replace(/\s+/g, ' ').trim();
        if (!txt) continue;
        const el = node.parentElement;
        if (!el) continue;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) continue;
        // skip script/style
        if (el.closest('script,style,template')) continue;
        // visibility check via rect
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        const color = parseColor(cs.color);
        if (!color) continue;
        const bg = nearestBg(el);
        if (!bg) continue;
        const ratio = contrast(color, bg);
        if (ratio === null) continue;
        const fontSize = parseFloat(cs.fontSize);
        const bold = parseInt(cs.fontWeight, 10) >= 700 || cs.fontWeight === 'bold';
        const large = fontSize >= 18 || (bold && fontSize >= 14);
        const esik = large ? 3 : 4.5;
        if (ratio < esik) {
          const key = el.tagName + '|' + el.className + '|' + txt.slice(0, 40);
          if (seen.has(key)) continue;
          seen.add(key);
          sonuc.push({
            tema: document.documentElement.getAttribute('data-theme'),
            gorunum: document.querySelector('section.on')?.id || '',
            eleman: el.tagName.toLowerCase(),
            sinif: String(el.className || '').slice(0, 80),
            metin: txt.slice(0, 60),
            renk: color,
            zemin: bg,
            oran: Number(ratio.toFixed(2)),
            esik,
            fontSize: Math.round(fontSize)
          });
        }
      }
      return sonuc;
    });
    ihlaller.push(...bulunan);
  }

  // açılır pencereler
  await sayfa.evaluate(() => {
    const dlg = document.getElementById('dlg');
    const body = document.getElementById('dlgBody');
    if (body) body.innerHTML = '<h2>Başlık</h2><p>Örnek metin</p><button class="btn">Düğme</button><button class="btn ghost">Ghost</button><input value="girdi" /><label>Etiket</label><span class="tag type-ceza">ceza</span><span class="tag type-hukuk">hukuk</span><span class="tag type-icra">icra</span><div class="warn">uyarı</div><div class="err">hata</div><div class="ok">tamam</div>';
    if (dlg && !dlg.open) dlg.showModal();
    const sd = document.getElementById('shareDlg');
    if (sd && !sd.open && sd.showModal) sd.showModal();
    const ed = document.getElementById('emailDlg');
    if (ed && !ed.open && ed.showModal) ed.showModal();
  });
  await sayfa.waitForTimeout(80);
  const modalBulunan = await sayfa.evaluate(() => {
    // reuse same logic inline (duplicate) - call a global if exists
    return window.__kontrastTara ? window.__kontrastTara() : [];
  });
  // fallback: re-run walker in modal context by re-evaluating full function
  const modalIhlal = await sayfa.evaluate(() => {
    function hexRgb(hex){const h=String(hex||'').trim().toUpperCase().replace('#','');if(!/^[0-9A-F]{6}$/.test(h))return null;return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)];}
    function rgbLum(r,g,b){const f=v=>{const s=v/255;return s<=0.04045?s/12.92:Math.pow((s+0.055)/1.055,2.4);};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b);}
    function contrast(hexA,hexB){const a=hexRgb(hexA),b=hexRgb(hexB);if(!a||!b)return null;const l1=rgbLum(a[0],a[1],a[2]),l2=rgbLum(b[0],b[1],b[2]);const hi=Math.max(l1,l2),lo=Math.min(l1,l2);return (hi+0.05)/(lo+0.05);}
    function parseColor(c){c=(c||'').trim();if(c===''||c==='transparent'||c==='rgba(0, 0, 0, 0)')return null;let m=c.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/);if(m){const h=x=>Number(x).toString(16).padStart(2,'0');return '#'+h(m[1])+h(m[2])+h(m[3]);}m=c.match(/^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/);if(m){if(parseFloat(m[4])<1)return null;const h=x=>Number(x).toString(16).padStart(2,'0');return '#'+h(m[1])+h(m[2])+h(m[3]);}if(/^#[0-9a-f]{6}$/i.test(c))return c.toUpperCase();return null;}
    function nearestBg(el){let cur=el;while(cur&&cur!==document.documentElement){const cs=getComputedStyle(cur);const bg=parseColor(cs.backgroundColor);if(bg)return bg;cur=cur.parentElement;}const hb=parseColor(getComputedStyle(document.body).backgroundColor);if(hb)return hb;return parseColor(getComputedStyle(document.documentElement).backgroundColor)||'#FFFFFF';}
    const sonuc=[];const seen=new Set();const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,null);let node;
    while((node=walker.nextNode())){const txt=node.nodeValue.replace(/\s+/g,' ').trim();if(!txt)continue;const el=node.parentElement;if(!el)continue;const cs=getComputedStyle(el);if(cs.display==='none'||cs.visibility==='hidden'||parseFloat(cs.opacity)===0)continue;if(el.closest('script,style,template'))continue;const rect=el.getBoundingClientRect();if(rect.width===0&&rect.height===0)continue;const color=parseColor(cs.color);if(!color)continue;const bg=nearestBg(el);if(!bg)continue;const ratio=contrast(color,bg);if(ratio===null)continue;const fontSize=parseFloat(cs.fontSize);const bold=parseInt(cs.fontWeight,10)>=700||cs.fontWeight==='bold';const large=fontSize>=18||(bold&&fontSize>=14);const esik=large?3:4.5;if(ratio<esik){const key=el.tagName+'|'+el.className+'|'+txt.slice(0,40);if(seen.has(key))continue;seen.add(key);sonuc.push({tema:document.documentElement.getAttribute('data-theme'),gorunum:'modal',eleman:el.tagName.toLowerCase(),sinif:String(el.className||'').slice(0,80),metin:txt.slice(0,60),renk:color,zemin:bg,oran:Number(ratio.toFixed(2)),esik,fontSize:Math.round(fontSize)});}}
    return sonuc;
  });
  ihlaller.push(...modalIhlal);

  // kapat
  await sayfa.evaluate(() => {
    ['dlg','shareDlg','emailDlg'].forEach(id=>{const d=document.getElementById(id);if(d&&d.open)d.close();});
  });

  return ihlaller;
};

const tum = [];
for (const t of ['light', 'dark']) {
  const v = await tarama(t);
  tum.push(...v);
}

await tarayici.close();

mkdirSync(join(kok, 'test-results'), { recursive: true });
writeFileSync(join(kok, 'test-results', 'kontrast.json'), JSON.stringify(tum, null, 2));

console.log(`Kontrast ihlal sayısı: ${tum.length}`);
if (tum.length > 0) {
  console.log(JSON.stringify(tum.slice(0, 20), null, 2));
  process.exit(1);
} else {
  console.log('0 ihlal — OK');
}
