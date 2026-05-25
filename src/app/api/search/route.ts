import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get('q');

  if (!query) {
    return NextResponse.json({ error: 'Query parameter "q" is required' }, { status: 400 });
  }

  try {
    // Construct the library search URL
    const encodedQuery = encodeURIComponent(query);
    // Format: C__S<query>__Orightresult__U?lang=eng
    const targetUrl = `https://nelligandecouverte.ville.montreal.qc.ca/iii/encore/search/C__S${encodedQuery}__Orightresult__U?lang=eng`;

    const res = await fetch(targetUrl, { cache: 'no-store', headers: { 'Cache-Control': 'no-cache' } });
    
    if (!res.ok) {
      throw new Error(`Library responded with status: ${res.status}`);
    }
    
    const html = await res.text();
    const $ = cheerio.load(html);

    const books: any[] = [];

    // We loop through each search-result-item wrapper for maximum accuracy
    $('.search-result-item').each((i, el) => {
      const titleEl = $(el).find('.dpBibTitle');
      const titleLink = titleEl.find('a').first();
      const titleRaw = titleLink.length ? titleLink.text() : titleEl.text();
      const title = titleRaw.replace(/\s+/g, ' ').trim();
      
      const authorRaw = $(el).find('.dpBibAuthor').text() || '';
      const author = authorRaw.replace(/\s+/g, ' ').trim();

      // Find the cover image inside this specific item
      let coverUrl: string | null = null;
      $(el).find('img').each((_, img) => {
        const src = $(img).attr('src') || '';
        if (src.includes('service=BibImage') || src.includes('isxn=')) {
          coverUrl = src.startsWith('http') ? src : `https://nelligandecouverte.ville.montreal.qc.ca${src}`;
        }
      });

      // Type of material (Book, DVD, etc)
      const formatRaw = $(el).find('.itemMedia').text() || 'Book';
      const format = formatRaw.replace(/\s+/g, ' ').trim();

      // Skip entries that don't have a valid title
      if (title) {
        books.push({
          id: i.toString(),
          title,
          author,
          coverUrl,
          format
        });
      }
    });

    return NextResponse.json({ 
      success: true, 
      query, 
      results: books 
    });

  } catch (error: any) {
    console.error('Scraping Error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
