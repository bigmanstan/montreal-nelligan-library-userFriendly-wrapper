import { NextResponse } from 'next/server';
import * as cheerio from 'cheerio';

export const dynamic = 'force-dynamic';

// Helper to extract only key=value pairs from raw Set-Cookie headers, discarding Path, HttpOnly, etc.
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
    const { code, pin } = await request.json();

    if (!code || !pin) {
      return NextResponse.json({ error: 'Card barcode and PIN are required' }, { status: 400 });
    }

    // 1. Handle Demo Account
    if (code === '123456789' && pin === '1234') {
      return NextResponse.json({
        success: true,
        isDemo: true,
        user: {
          name: 'Jean-Pierre Roy',
          card: '123456789',
          fines: '$2.50',
          holds: 2,
          checkouts: 4
        },
        token: 'demo-session-active'
      });
    }

    // 2. Real Account - Scrape Montreal CAS (Central Authentication Service)
    const baseUrl = 'https://nelligandecouverte.ville.montreal.qc.ca';
    
    // Step A: Fetch homepage to establish session and grab initial cookies
    let homeCookies = '';
    let loginPath = '/iii/encore/Sdologin?lang=eng';
    const allSetCookies: string[] = [];

    try {
      console.log('[DEBUG] Fetching homepage to grab session cookies...');
      const homeRes = await fetch(`${baseUrl}/iii/encore/?lang=eng`, {
        cache: 'no-store',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
        }
      });

      if (homeRes.ok) {
        const homeHtml = await homeRes.text();
        const $home = cheerio.load(homeHtml);
        const homeHeaders = homeRes.headers.getSetCookie();
        allSetCookies.push(...homeHeaders);
        homeCookies = parseAndCleanCookies(homeHeaders);

        // Find the dynamic login link
        $home('a').each((_, el) => {
          const href = $home(el).attr('href') || '';
          if (href.includes('Sdologin')) {
            loginPath = href;
          }
        });
        console.log('[DEBUG] Resolved dynamic loginPath:', loginPath);
      } else {
        console.warn(`[WARNING] Homepage fetch returned status ${homeRes.status}. Using static fallback for loginPath.`);
      }
    } catch (err) {
      console.error('[ERROR] Error fetching homepage, using static fallbacks:', err);
    }

    // Step B: Fetch the CAS login page to get form parameters and tokens
    console.log('[DEBUG] Fetching CAS login page at:', `${baseUrl}${loginPath}`);
    const loginPageRes = await fetch(`${baseUrl}${loginPath}`, {
      cache: 'no-store',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Cookie': homeCookies
      }
    });

    const loginHtml = await loginPageRes.text();
    const $login = cheerio.load(loginHtml);
    
    allSetCookies.push(...loginPageRes.headers.getSetCookie());
    const loginCookies = parseAndCleanCookies(allSetCookies);

    const form = $login('form').first();
    const actionUrl = form.attr('action');
    const ltToken = form.find('input[name="lt"]').attr('value');

    if (!actionUrl || !ltToken) {
      throw new Error('CAS authorization token could not be scraped.');
    }

    const postTarget = new URL(actionUrl, loginPageRes.url).toString();

    // Step C: POST login credentials
    const params = new URLSearchParams();
    params.append('code', code);
    params.append('pin', pin);
    params.append('lt', ltToken);
    params.append('_eventId', 'submit');
    params.append('Submit', 'Submit');

    console.log('[DEBUG] Submitting to CAS:', postTarget);
    console.log('[DEBUG] Request params:', params.toString());
    console.log('[DEBUG] Request cookies:', loginCookies);

    const authRes = await fetch(postTarget, {
      method: 'POST',
      body: params,
      redirect: 'manual', // We must intercept the 302 CAS redirect manually to extract secure cookies
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Cookie': loginCookies
      }
    });

    console.log('[DEBUG] CAS Response Status:', authRes.status);
    console.log('[DEBUG] CAS Response Headers:', JSON.stringify(Object.fromEntries(authRes.headers.entries()), null, 2));

    // Check if redirect occurs (usually indicates CAS authenticated successfully)
    if (authRes.status === 302) {
      const redirectTarget = authRes.headers.get('location') || '';
      console.log('[DEBUG] Successful CAS authentication. Starting redirection cookie-accumulation loop...');
      
      let currentUrl = redirectTarget;
      let currentCookies = parseAndCleanCookies([
        ...allSetCookies,
        ...authRes.headers.getSetCookie()
      ]);

      // Manual Redirect Loop (max 6 hops) to capture and maintain cookie state across subdomains
      for (let hop = 0; hop < 6; hop++) {
        console.log(`[DEBUG] Redirection Hop ${hop + 1} -> Fetching:`, currentUrl);
        
        const hopRes = await fetch(currentUrl, {
          cache: 'no-store',
          redirect: 'manual',
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
            'Cookie': currentCookies
          }
        });

        const newCookies = hopRes.headers.getSetCookie();
        if (newCookies.length > 0) {
          currentCookies = parseAndCleanCookies([currentCookies, ...newCookies]);
        }

        if (hopRes.status === 302 || hopRes.status === 301) {
          const nextUrl = hopRes.headers.get('location') || '';
          currentUrl = nextUrl.startsWith('http') ? nextUrl : `${baseUrl}${nextUrl}`;
        } else {
          console.log(`[DEBUG] Redirection loop completed successfully with status ${hopRes.status} at URL:`, currentUrl);
          break;
        }
      }

      // Return credentials & cookies to client (client will present this on checkouts request)
      return NextResponse.json({
        success: true,
        isDemo: false,
        user: {
          name: 'Library Member',
          card: code
        },
        sessionCookie: currentCookies
      });
    }

    // If it didn't redirect, let's print the HTML response to see what error CAS is showing
    const errorHtml = await authRes.text();
    const $error = cheerio.load(errorHtml);
    
    // CAS error messages are typically displayed in .errors or .status blocks
    const casErrorMessage = $error('.errors, .status, .err, #status, #errors').text().trim() || 'Unknown CAS rejection';
    console.log('[DEBUG] CAS error parsed:', casErrorMessage);
    console.log('[DEBUG] HTML body excerpt:', errorHtml.substring(0, 800));

    return NextResponse.json({ 
      success: false, 
      error: `Library system rejected authentication: ${casErrorMessage || 'Please verify your card and PIN details.'}` 
    }, { status: 401 });

  } catch (error: any) {
    console.error('Auth API Error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
