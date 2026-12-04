// Recebe o link de um pin, baixa a imagem e salva nas Referências.
// Aceita o login do app (Authorization) ou a chave do Atalho do iPhone ({ key }).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

function findImage(html: string): string | null {
  const metas = [...html.matchAll(/<meta[^>]+>/gi)].map((m) => m[0]);
  for (const name of ['og:image', 'twitter:image', 'og:image:secure_url']) {
    const tag = metas.find((t) => new RegExp(`(property|name)=["']${name}["']`, 'i').test(t));
    const c = tag?.match(/content=["']([^"']+)["']/i)?.[1];
    if (c) return c.replace(/&amp;/g, '&');
  }
  const any = html.match(/https:\/\/i\.pinimg\.com\/(?:originals|736x)\/[^"'\s\\]+\.(?:jpg|jpeg|png|webp)/i);
  return any ? any[0] : null;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const secret = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default;
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, secret!);
    // aceita JSON ou formulário, com nomes em maiúscula/minúscula (o Atalhos do iPhone varia)
    const rawText = await req.text();
    let body: Record<string, unknown> = {};
    try { body = JSON.parse(rawText); } catch { body = Object.fromEntries(new URLSearchParams(rawText)); }
    const get = (k: string) => {
      const hit = Object.entries(body).find(([n]) => n.trim().toLowerCase() === k);
      return hit ? (Array.isArray(hit[1]) ? hit[1].join(' ') : String(hit[1] ?? '')) : '';
    };
    // procura o link no campo url e, se não achar, em qualquer parte do que chegou
    const links = (get('url') + ' ' + rawText).match(/https?:\/\/[^\s"'\\,}\]]+/g) || [];
    const url = links.find((l) => /pin\.it|pinterest\./i.test(l)) || links[0];
    const brand = get('brand') || 'IPHONE CAPIXABA';
    const note = get('note');
    console.log('chegou', JSON.stringify({ campos: Object.keys(body), tipo: req.headers.get('content-type'), temLink: !!url, url: url?.slice(0, 60) }));
    if (!url) return json({ error: 'sem link: o atalho não mandou o link do pin' }, 400);
    body.key = get('key');

    // quem está mandando?
    let userId: string | null = null;
    if (body.key) {
      const { data } = await admin.from('share_keys').select('user_id').eq('key', String(body.key)).maybeSingle();
      userId = data?.user_id ?? null;
    } else {
      const token = (req.headers.get('Authorization') || '').replace('Bearer ', '');
      const { data } = await admin.auth.getUser(token);
      userId = data.user?.id ?? null;
    }
    if (!userId) return json({ error: 'não autorizado' }, 401);

    // abre o pin e acha a imagem
    const page = await fetch(url, { headers: { 'User-Agent': UA, 'Accept-Language': 'pt-BR' }, redirect: 'follow' });
    const html = await page.text();
    let img = findImage(html);
    if (!img) return json({ error: 'não achei a imagem do pin' }, 422);
    img = img.replace(/\/(236x|474x|564x)\//, '/736x/');

    const pic = await fetch(img, { headers: { 'User-Agent': UA } });
    if (!pic.ok) return json({ error: 'não consegui baixar a imagem' }, 422);
    const type = pic.headers.get('content-type') || 'image/jpeg';
    const ext = type.includes('png') ? 'png' : type.includes('webp') ? 'webp' : 'jpg';
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const up = await admin.storage.from('refs').upload(path, await pic.arrayBuffer(), { contentType: type });
    if (up.error) throw up.error;

    const { data: ref, error } = await admin.from('refs')
      .insert({ user_id: userId, brand, note, pin_url: page.url || url, image_path: path })
      .select().single();
    if (error) throw error;
    return json({ ok: true, ref });
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
