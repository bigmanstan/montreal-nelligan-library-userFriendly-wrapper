import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const { sessionCookie, isDemo, loanId } = await request.json();

    if (!loanId) {
      return NextResponse.json({ error: 'Loan ID is required' }, { status: 400 });
    }

    // 1. Simulate Renewal for Demo Account
    if (isDemo || sessionCookie === 'demo-session-active') {
      // Calculate a new due date 21 days from today
      const futureDate = new Date();
      futureDate.setDate(futureDate.getDate() + 21);
      
      const options: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'long', day: 'numeric' };
      const formattedDate = futureDate.toLocaleDateString('en-US', options);

      return NextResponse.json({
        success: true,
        renewed: true,
        loanId,
        newDueDate: formattedDate,
        newDueDays: 21,
        message: 'Successfully renewed in demo mode!'
      });
    }

    if (!sessionCookie) {
      return NextResponse.json({ error: 'Session cookie is required' }, { status: 401 });
    }

    // 2. Real Account - Scrape and execute POST to submit renewal form
    const baseUrl = 'https://nelligandecouverte.ville.montreal.qc.ca';
    
    const params = new URLSearchParams();
    params.append(loanId, loanId); // loanId represents the checkbox name, e.g. "renew0"
    params.append('requestRenewSome', 'Renew Selected');

    const res = await fetch(`${baseUrl}/iii/encore/myaccount?lang=eng`, {
      method: 'POST',
      body: params,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Cookie': sessionCookie
      }
    });

    if (!res.ok) {
      throw new Error(`Failed to submit renewal to library. Status: ${res.status}`);
    }

    return NextResponse.json({
      success: true,
      renewed: true,
      loanId,
      message: 'Renewal request submitted successfully to Montreal Catalog!'
    });

  } catch (error: any) {
    console.error('Renew API Error:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
