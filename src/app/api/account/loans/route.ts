import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';

export const dynamic = 'force-dynamic';

function parseAndCleanCookies(cookieHeaders: string[]): string {
  const cookiesMap = new Map<string, string>();
  for (const header of cookieHeaders) {
    const parts = header.split(';');
    if (parts.length > 0) {
      const nameValue = parts[0].trim();
      const eqIdx = nameValue.indexOf('=');
      if (eqIdx > 0) {
        const name = nameValue.substring(0, eqIdx).trim();
        const value = nameValue.substring(eqIdx + 1).trim();
        if (name && value) {
          cookiesMap.set(name, value);
        }
      }
    }
  }
  return Array.from(cookiesMap.entries())
    .map(([name, value]) => `${name}=${value}`)
    .join('; ');
}

export async function POST(request: Request) {
  try {
    const { sessionCookie, isDemo, barcode, pin } = await request.json();

    // 1. Return Mock Data for Demo Account
    if (isDemo || sessionCookie === 'demo-session-active') {
      return NextResponse.json({
        success: true,
        fines: '$2.50',
        holdsCount: 2,
        holds: [
          { title: 'The Hobbit', status: 'Ready for Pickup (Langelier Branch)', type: 'Book' },
          { title: 'Interstellar (4K Ultra HD)', status: 'In Transit', type: 'Blu-ray' }
        ],
        loans: [
          {
            id: 'loan-1',
            title: 'Dune: Part Two (Deuxième Partie)',
            author: 'Villeneuve, Denis, director',
            format: 'Blu-ray',
            dueDays: -2, // Overdue
            dueDate: 'May 23, 2026',
            coverUrl: 'https://nelligandecouverte.ville.montreal.qc.ca/iii/encore/home?image_size=thumb&lang=eng&service=BibImage&upc=883929802135',
            renewCount: 0,
            canRenew: true
          },
          {
            id: 'loan-2',
            title: 'Légendes de Dune. 3, Princesse de Dune',
            author: 'Herbert, Brian, auteur',
            format: 'Book',
            dueDays: 3, // Due Soon
            dueDate: 'May 28, 2026',
            coverUrl: 'https://nelligandecouverte.ville.montreal.qc.ca/iii/encore/home?image_size=thumb&isxn=9782266353489&lang=eng&service=BibImage',
            renewCount: 1,
            canRenew: true
          },
          {
            id: 'loan-3',
            title: 'Harry Potter and the Philosopher\'s Stone',
            author: 'Rowling, J. K.',
            format: 'Book',
            dueDays: 12, // Safe
            dueDate: 'June 6, 2026',
            coverUrl: 'https://nelligandecouverte.ville.montreal.qc.ca/iii/encore/home?image_size=thumb&isxn=9780747532743&lang=eng&service=BibImage',
            renewCount: 0,
            canRenew: true
          },
          {
            id: 'loan-4',
            title: 'Project Hail Mary',
            author: 'Weir, Andy, auteur',
            format: 'Book',
            dueDays: 21, // Safe
            dueDate: 'June 15, 2026',
            coverUrl: 'https://nelligandecouverte.ville.montreal.qc.ca/iii/encore/home?image_size=thumb&isxn=9780593135204&lang=eng&service=BibImage',
            renewCount: 0,
            canRenew: true
          }
        ]
      });
    }

    if (!sessionCookie) {
      return NextResponse.json({ error: 'Session cookie is required for real accounts' }, { status: 401 });
    }

    // Helper to parse loans from a given Cheerio object
    function parseLoansFromHtml($page: cheerio.CheerioAPI): any[] {
      const parsedLoans: any[] = [];
      $page('tr.patronElement, .patronItems tr, .patronElement, tr.patFuncEntry').each((i, row) => {
        const titleLink = $page(row).find('.patronItemsTitle a, td a, .patFuncBibTitle a').first();
        const titleRaw = titleLink.text() || $page(row).find('.patronItemsTitle, .patFuncBibTitle').text();
        const title = titleRaw.replace(/\s+/g, ' ').trim();

        if (!title) return; // Skip empty rows

        const authorRaw = $page(row).find('.patronItemsAuthor').text() || '';
        const author = authorRaw.replace(/\s+/g, ' ').trim();

        const dueDateRaw = $page(row).find('.patronItemsDueDate, .patronItemsDate, .patFuncStatus').text() || '';
        let dueDate = dueDateRaw.replace(/\s+/g, ' ').replace('DUE', '').trim();

        // Determine due days remaining
        let dueDays = 14; // fallback
        if (dueDate) {
          // Classic typical date format: "26-05-27" (YY-MM-DD) or "June 15, 2026"
          let dateParsed = Date.parse(dueDate);
          if (isNaN(dateParsed) && dueDate.match(/^\d{2}-\d{2}-\d{2}$/)) {
            const [yy, mm, dd] = dueDate.split('-');
            const fullYear = parseInt(yy, 10) < 50 ? `20${yy}` : `19${yy}`;
            dateParsed = Date.parse(`${fullYear}-${mm}-${dd}`);
            dueDate = new Date(dateParsed).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
          }
          if (!isNaN(dateParsed)) {
            const diffTime = dateParsed - Date.now();
            dueDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          }
        }

        // Check cover image inside the row
        let coverUrl: string | null = null;
        $page(row).find('img').each((_, img) => {
          const src = $page(img).attr('src') || '';
          if (src.includes('service=BibImage') || src.includes('isxn=')) {
            coverUrl = src.startsWith('http') ? src : `${baseUrl}${src}`;
          }
        });

        // Renew capability and renewal id extraction
        const renewInput = $page(row).find('input[type="checkbox"][name^="renew"], input[type="checkbox"][name^="name_pfmark"]');
        const renewId = renewInput.attr('value') || renewInput.attr('name') || null;
        const canRenew = !!renewInput.length;

        const formatRaw = $page(row).find('.itemMedia').text() || 'Book';
        const format = formatRaw.replace(/\s+/g, ' ').trim();

        const recordHref = titleLink.attr('href') || null;

        parsedLoans.push({
          id: renewId || `real-loan-${i}`,
          title,
          author,
          format,
          dueDate,
          dueDays,
          coverUrl,
          recordHref,
          renewCount: 0,
          canRenew
        });
      });
      return parsedLoans;
    }

    // 2. Real Account - Fetch & Parse actual Montreal catalog loan list
    const baseUrl = 'https://nelligandecouverte.ville.montreal.qc.ca';

    // We try to fetch the classic Sierra WebPAC patron dashboard because it lists all checkouts directly in standard HTML.
    console.log('[DEBUG] Fetching classic WebPAC patroninfo dashboard...');
    try {
      const classicRes = await fetch(`https://nelligan.ville.montreal.qc.ca/patroninfo`, {
        cache: 'no-store',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Cookie': sessionCookie
        }
      });

      if (classicRes.ok) {
        const classicHtml = await classicRes.text();
        const $classic = cheerio.load(classicHtml);
        console.log('[DEBUG] classic WebPAC fetched. Page Title:', $classic('title').text().trim());
        console.log('[DEBUG] Length of classic HTML:', classicHtml.length);
        console.log('[DEBUG] Classic Body Excerpt:', $classic('body').text().replace(/\s+/g, ' ').substring(0, 1000));
        
        // Let's log classic links and tables
        console.log('[DEBUG] Classic Tables Count:', $classic('table').length);
        $classic('table').each((i, table) => {
          console.log(`[DEBUG] Table [${i}]: class="${$classic(table).attr('class')}" id="${$classic(table).attr('id')}"`);
        });
      }
    } catch (err) {
      console.error('[ERROR] Error fetching classic WebPAC patroninfo:', err);
    }
    
    // We fetch the standard retro layout (without suite=cobalt) first because it is highly reliable and loads the items list directly without JS.
    console.log('[DEBUG] Fetching real account checkouts from myaccount (retro)...');
    let res = await fetch(`${baseUrl}/iii/encore/myaccount?lang=eng`, {
      cache: 'no-store',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Cookie': sessionCookie
      }
    });

    if (!res.ok) {
      throw new Error(`Failed to load account details. Status: ${res.status}`);
    }

    let html = await res.text();
    
    // Save to workspace for complete inspection using view_file
    try {
      const fs = require('fs');
      fs.writeFileSync('D:\\coding\\library-wrapper\\myaccount_raw.html', html, 'utf8');
      console.log('[DEBUG] Saved raw myaccount HTML to myaccount_raw.html');
    } catch (e) {
      console.error('[ERROR] Failed to save raw HTML:', e);
    }

    let $ = cheerio.load(html);

    console.log('[DEBUG] myaccount HTML fetched. Page Title:', $('title').text().trim());
    console.log('[DEBUG] Length of HTML:', html.length);
    
    // Log all headings (h1, h2, h3)
    $('h1, h2, h3').each((idx, el) => {
      console.log(`[DEBUG] Heading [${$(el).prop('tagName')}]:`, $(el).text().replace(/\s+/g, ' ').trim());
    });

    // Parse Patron Name
    let patronName = 'Library Member';
    const parsedPatronName = $('.patronName, #patronName, .patronNameClass, .patronNameInfo, .patronNameText').text().trim();
    if (parsedPatronName) {
      patronName = parsedPatronName.replace(/\s+/g, ' ');
    } else {
      $('h1, h2, h3').each((_, el) => {
        const text = $(el).text().replace(/\s+/g, ' ').trim();
        // Look for the "Singh, Ishmeet" format (contains a comma, doesn't contain UI text/nav items/dates/etc.)
        if (text && text.includes(',') && !text.includes('Search') && !text.includes('Catalog') && !text.includes('Filter') && !text.includes('Items') && !text.includes('Logout') && !text.includes('Due') && !text.includes('Sign')) {
          patronName = text;
        }
      });
    }
    console.log('[DEBUG] Parsed patron name:', patronName);

    // LOG ALL LINKS AND ELEMENT STRUCTURE ON THE LIVE PAGE
    console.log('[DEBUG] --- Live Retro Page Analysis ---');
    $('a').each((idx, el) => {
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      const href = $(el).attr('href') || '';
      console.log(`[DEBUG] A-Tag [${idx}]: text="${text}" href="${href}"`);
    });
    console.log('[DEBUG] All tables found:', $('table').length);
    $('table').each((idx, el) => {
      console.log(`[DEBUG] Table [${idx}]: class="${$(el).attr('class')}" id="${$(el).attr('id')}"`);
    });

    let loans: any[] = [];
    const holds: any[] = [];
    let fines = '$0.00';

    // Parse Fines
    const finesText = $('.patronFines, .fineAmount, .patronFinesAmount').text().trim();
    if (finesText) {
      fines = finesText.replace(/\s+/g, ' ');
    }
    console.log('[DEBUG] Parsed fines text:', fines);

    // Dynamic Patron ID Extraction
    let patronId = '';
    const patronIdMatch = html.match(/patroninfo\*eng\/(\d+)/) || html.match(/patroninfo\S*\/(\d+)/);
    if (patronIdMatch && patronIdMatch[1]) {
      patronId = patronIdMatch[1];
    }
    console.log('[DEBUG] Parsed Patron ID:', patronId);

    if (patronId) {
      const itemsUrl = `https://nelligan.ville.montreal.qc.ca/dp/patroninfo*eng/${patronId}/items`;
      console.log('[DEBUG] Fetching classic WebPAC /dp/ checkouts directly at:', itemsUrl);
      try {
        const itemsRes = await fetch(itemsUrl, {
          cache: 'no-store',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Cookie': sessionCookie
          }
        });
        console.log('[DEBUG] Classic WebPAC /dp/ response status:', itemsRes.status);
        console.log('[DEBUG] Classic WebPAC /dp/ response headers:', JSON.stringify(Object.fromEntries(itemsRes.headers.entries()), null, 2));
        
        const itemsHtml = await itemsRes.text();
        console.log('[DEBUG] Classic WebPAC /dp/ HTML length:', itemsHtml.length);
        console.log('[DEBUG] Classic WebPAC /dp/ HTML preview:', itemsHtml.replace(/\s+/g, ' ').substring(0, 800));

        if (itemsRes.ok) {
          try {
            const fs = require('fs');
            fs.writeFileSync('D:\\coding\\library-wrapper\\classic_raw.html', itemsHtml, 'utf8');
            console.log('[DEBUG] Saved classic checkouts HTML to classic_raw.html');
          } catch (e) {
            console.error('[ERROR] Failed to save classic HTML:', e);
          }

          // Check if WebPAC is asking for validation/re-login
          if (itemsHtml.includes('validation has expired') || itemsHtml.includes('Please enter the following information') || itemsHtml.includes('patform')) {
            console.log('[DEBUG] Validation expired detected. Attempting background re-login/verification...');
            if (barcode && pin) {
              const reauthParams = new URLSearchParams();
              reauthParams.append('code', barcode);
              reauthParams.append('pin', pin);
              reauthParams.append('pat_submit', 'xxx');

              const newSetCookies = itemsRes.headers.getSetCookie();
              const mergedCookies = parseAndCleanCookies([sessionCookie, ...newSetCookies]);

              const reauthRes = await fetch(itemsUrl, {
                method: 'POST',
                body: reauthParams,
                headers: {
                  'Content-Type': 'application/x-www-form-urlencoded',
                  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
                  'Cookie': mergedCookies,
                  'Origin': 'https://nelligan.ville.montreal.qc.ca',
                  'Referer': itemsUrl
                }
              });

              if (reauthRes.ok) {
                const reauthHtml = await reauthRes.text();
                console.log('[DEBUG] Re-authentication completed. Length:', reauthHtml.length);
                try {
                  require('fs').writeFileSync('D:\\coding\\library-wrapper\\reauth_raw.html', reauthHtml, 'utf8');
                } catch (e) {}
                const $reauth = cheerio.load(reauthHtml);
                
                loans = parseLoansFromHtml($reauth);
                console.log(`[DEBUG] Scraped Loans Count after background re-authentication: ${loans.length}`);
              } else {
                console.warn('[WARNING] Background re-authentication failed with status:', reauthRes.status);
              }
            } else {
              console.warn('[WARNING] Cannot re-authenticate because barcode or pin was not provided in the request body.');
            }
          } else {
            const $items = cheerio.load(itemsHtml);
            loans = parseLoansFromHtml($items);
            console.log(`[DEBUG] Parsed Loans Count from Classic WebPAC /dp/: ${loans.length}`);
          }

          // ASYNC COVER FETCH: If classic page returned loans without covers, fetch their records to grab the image
          for (let i = 0; i < loans.length; i++) {
            if (!loans[i].coverUrl && loans[i].recordHref) {
               try {
                 let recordUrl = '';
                 const match = loans[i].recordHref.match(/record=(b\d+)/);
                 if (match && match[1]) {
                   recordUrl = `https://nelligandecouverte.ville.montreal.qc.ca/iii/encore/record/C__R${match[1]}`;
                 } else {
                   recordUrl = loans[i].recordHref.startsWith('http') 
                     ? loans[i].recordHref 
                     : `https://nelligan.ville.montreal.qc.ca${loans[i].recordHref}`;
                 }
                 
                 const recRes = await fetch(recordUrl, {
                   headers: {
                     'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
                   }
                 });
                 if (recRes.ok) {
                   const recHtml = await recRes.text();
                   const $rec = cheerio.load(recHtml);
                   $rec('img').each((_, img) => {
                     const src = $rec(img).attr('src') || '';
                     if (src.includes('service=BibImage') || src.includes('isxn=')) {
                       const cleanSrc = src.replace(/;jsessionid=[^?]+\?/, '?');
                       loans[i].coverUrl = cleanSrc.startsWith('http') ? cleanSrc : `https://nelligandecouverte.ville.montreal.qc.ca${cleanSrc}`;
                     }
                   });
                 }
               } catch (err) {
                 console.error('[ERROR] Failed to fetch cover for loan:', loans[i].title);
               }
            }
          }
        }
      } catch (err) {
        console.error('[ERROR] Error fetching Classic WebPAC /dp/ page:', err);
      }
    }

    // Fallback in case classic items fetch returned nothing or failed
    if (loans.length === 0) {
      console.log('[DEBUG] Classic page returned 0 loans. Trying with standard Encore retro parse...');
      loans = parseLoansFromHtml($);
    }

    // Secondary fallback in case standard parse still returned nothing
    if (loans.length === 0) {
      console.log('[DEBUG] Retro parse returned 0 loans. Trying suite=cobalt or secondary URL...');
      
      // Let's search for a checkouts/loans sub-tab link
      let secondaryLink = '';
      $('a').each((_, el) => {
        const text = $(el).text().toLowerCase();
        const href = $(el).attr('href') || '';
        if (href && (text.includes('due soon') || text.includes('checked out') || text.includes('items checked') || text.includes('materials due') || text.includes('prêt') || text.includes('materials checked'))) {
          secondaryLink = href;
        }
      });

      const fetchTargetUrl = secondaryLink 
        ? (secondaryLink.startsWith('http') ? secondaryLink : `${baseUrl}${secondaryLink}`)
        : `${baseUrl}/iii/encore/myaccount?lang=eng&suite=cobalt`;

      console.log('[DEBUG] Fetching checkouts from fallback URL:', fetchTargetUrl);
      const secondaryRes = await fetch(fetchTargetUrl, {
        cache: 'no-store',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Cookie': sessionCookie
        }
      });

      if (secondaryRes.ok) {
        const secondaryHtml = await secondaryRes.text();
        const $secondary = cheerio.load(secondaryHtml);
        loans = parseLoansFromHtml($secondary);
        console.log(`[DEBUG] Scraped Loans Count after secondary fetch: ${loans.length}`);
      }
    }

    // Parse holds
    $('tr.patronHoldElement, .patronHolds tr').each((_, row) => {
      const title = $(row).find('.patronHoldsTitle').text().replace(/\s+/g, ' ').trim();
      if (!title) return;
      const status = $(row).find('.patronHoldsStatus').text().replace(/\s+/g, ' ').trim();
      holds.push({ title, status, type: 'Book' });
    });

    return NextResponse.json({
      success: true,
      patronName,
      fines,
      holdsCount: holds.length,
      holds,
      loans
    });

  } catch (error: any) {
    console.error('Loans API Error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
