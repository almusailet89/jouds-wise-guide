import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeadersFor } from "../_shared/cors.ts";
import { requireUser } from "../_shared/auth.ts";

// 2026-12-21 security hardening: signed-in users only, at most 20 symbols,
// symbols must look like ticker codes. Note: news below is still demo data.

const SYMBOL_RE = /^[A-Za-z0-9.\-]{1,12}$/;

serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  const user = await requireUser(req);
  if (!user) {
    return new Response(JSON.stringify({ error: 'Authorization required', news: {} }), {
      status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_ANON_KEY') ?? ''
    );

    const { symbols } = await req.json();

    if (!symbols || !Array.isArray(symbols)) {
      throw new Error('Symbols array is required');
    }
    if (symbols.length > 20 || !symbols.every((s: unknown) => typeof s === 'string' && SYMBOL_RE.test(s))) {
      throw new Error('Invalid symbols');
    }

    const news: any[] = [];

    const fourHoursAgo = new Date(Date.now() - 4 * 60 * 60 * 1000);

    const { data: cachedNews } = await supabase
      .from('news_cache')
      .select('*')
      .in('symbol', symbols)
      .gte('fetched_at', fourHoursAgo.toISOString())
      .order('published_at', { ascending: false })
      .limit(3 * symbols.length);

    const cachedSymbols = new Set(cachedNews?.map((n: any) => n.symbol) || []);
    const symbolsToFetch = symbols.filter((s: string) => !cachedSymbols.has(s));

    for (const symbol of symbolsToFetch) {
      try {
        // Demo data. A real implementation would call a news API here.
        const mockNews = [
          {
            symbol,
            title: `${symbol} Reports Strong Quarterly Earnings`,
            source: 'Financial Times',
            url: `https://example.com/news/${symbol.toLowerCase()}-earnings`,
            published_at: new Date(Date.now() - Math.random() * 24 * 60 * 60 * 1000).toISOString(),
            content: `${symbol} announced strong quarterly results with revenue growth exceeding expectations.`
          },
          {
            symbol,
            title: `Market Analysis: ${symbol} Shows Positive Momentum`,
            source: 'Reuters',
            url: `https://example.com/news/${symbol.toLowerCase()}-analysis`,
            published_at: new Date(Date.now() - Math.random() * 48 * 60 * 60 * 1000).toISOString(),
            content: `Technical analysis suggests ${symbol} is showing positive momentum in recent trading sessions.`
          },
          {
            symbol,
            title: `${symbol} Announces Strategic Partnership`,
            source: 'Bloomberg',
            url: `https://example.com/news/${symbol.toLowerCase()}-partnership`,
            published_at: new Date(Date.now() - Math.random() * 72 * 60 * 60 * 1000).toISOString(),
            content: `${symbol} has announced a new strategic partnership to expand its market presence.`
          }
        ];

        for (const article of mockNews) {
          const { error } = await supabase
            .from('news_cache')
            .insert({ ...article, fetched_at: new Date().toISOString() });
          if (!error) news.push(article);
        }
      } catch (error) {
        console.error(`Error fetching news for ${symbol}:`, error);
      }
    }

    if (cachedNews) {
      news.push(...cachedNews.map((item: any) => ({
        symbol: item.symbol,
        title: item.title,
        source: item.source,
        url: item.url,
        published_at: item.published_at,
        content: item.content
      })));
    }

    const groupedNews = symbols.reduce((acc: Record<string, any[]>, symbol: string) => {
      acc[symbol] = news
        .filter(n => n.symbol === symbol)
        .sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime())
        .slice(0, 3);
      return acc;
    }, {} as Record<string, any[]>);

    return new Response(JSON.stringify({ news: groupedNews }), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });

  } catch (error) {
    console.error('Error in get-financial-news function:', error);
    return new Response(JSON.stringify({ error: (error as Error).message, news: {} }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
