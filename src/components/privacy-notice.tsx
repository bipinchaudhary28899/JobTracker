import type { ReactNode } from "react";
import {
  BOARD_URL, PRIVACY_NOTICE_CHANGES, PRIVACY_NOTICE_DATE, PRIVACY_NOTICE_DATE_HI, PRIVACY_NOTICE_VERSION, RESPONSE_DAYS,
} from "@/lib/privacy";

// JobTracker's privacy notice under India's DPDP Act 2023 and DPDP Rules 2025 (Rule 3: standalone,
// plain language, itemised data and purposes, how to withdraw consent, use rights and complain).
// English and Hindi; the DPDP Act s.5(3) lets people read it in English or an Eighth Schedule language.
// When you change what is collected, why, or who receives it, update both languages and bump
// PRIVACY_NOTICE_VERSION in src/lib/privacy.ts so everyone is asked to agree again.

export type NoticeLang = "en" | "hi";
type Contact = { email: string | null; operator: string | null };

/** The privacy contact: an email address when one is set, otherwise the form at the end of the page. */
function Mail({ email, missing }: { email: string | null; missing: string }) {
  return email
    ? <a href={`mailto:${email}`} className="font-medium text-foreground underline underline-offset-4">{email}</a>
    : <a href="/privacy#contact" className="font-medium text-foreground underline underline-offset-4">{missing}</a>;
}

function H({ id, children }: { id: string; children: ReactNode }) {
  return <h2 id={id} className="mt-10 scroll-mt-20 text-lg font-semibold tracking-tight text-foreground">{children}</h2>;
}

function DataList({ rows, what, why }: { rows: [ReactNode, ReactNode][]; what: string; why: string }) {
  return (
    <dl className="mt-4 divide-y divide-border overflow-hidden rounded-xl border border-border">
      <div className="hidden bg-muted/40 px-4 py-2 text-xs font-medium uppercase tracking-wide text-muted-foreground sm:grid sm:grid-cols-2 sm:gap-6">
        <span>{what}</span><span>{why}</span>
      </div>
      {rows.map(([d, p], i) => (
        <div key={i} className="grid gap-1 px-4 py-3 sm:grid-cols-2 sm:gap-6">
          <dt className="text-foreground">{d}</dt>
          <dd>{p}</dd>
        </div>
      ))}
    </dl>
  );
}

const ul = "mt-3 list-disc space-y-2 pl-5";

export function PrivacyNotice({ lang, contact }: { lang: NoticeLang; contact: Contact }) {
  return lang === "hi" ? <NoticeHi contact={contact} /> : <NoticeEn contact={contact} />;
}

function NoticeEn({ contact }: { contact: Contact }) {
  const mail = <Mail email={contact.email} missing="the contact form at the end of this page" />;
  return (
    <article lang="en" className="text-[15px] leading-7 text-muted-foreground">
      <h1 className="text-3xl font-bold tracking-tight text-foreground">Privacy notice</h1>
      <p className="mt-2 text-sm">Effective {PRIVACY_NOTICE_DATE} · Version {PRIVACY_NOTICE_VERSION}</p>
      <p className="mt-6">
        JobTracker helps you track your job search. This notice explains, in plain words, what personal data we collect, why,
        who else handles it, how long we keep it, and the rights you have under India&rsquo;s Digital Personal Data Protection
        Act, 2023 (the DPDP Act) and the DPDP Rules, 2025. We process your data only with your consent, which you give when you
        create your account and can withdraw at any time.
      </p>

      <H id="who">1. Who we are</H>
      <p className="mt-3">
        JobTracker is run by {contact.operator ?? "its operator"} (&ldquo;we&rdquo;). Under the DPDP Act we are the Data Fiduciary for
        your data. For any question about your data, use {mail}.
      </p>

      <H id="what">2. What we collect and why</H>
      <DataList what="Data" why="Why we need it" rows={[
        [<><strong>Account:</strong> your name, email address and password (stored only as a bcrypt hash). If you sign in with Google, also your Google account ID and profile picture link.</>,
          "To create your account, sign you in and show who is signed in."],
        [<><strong>Settings:</strong> time zone, job track, goals and reminder choices.</>,
          "To count your streaks and remind you at the right time."],
        [<><strong>Job-search records you enter:</strong> applications (company, role, link, location, status, dates, salary figures, notes), salary offers and pay ranges, interview rounds and the questions asked, activities, daily tasks, LinkedIn and Naukri profile numbers, your own LinkedIn posts with their numbers and drafts, and career portals.</>,
          "To run your tracker, calendar, analytics and reminders."],
        [<><strong>Yearly totals:</strong> how many applications you sent and companies you applied to, your interviews, active days, busiest day and longest streak, worked out from the records above.</>,
          "To show you, in the last week of December, how your year compares with other JobTracker users. Others see only how many people did as much as they did or more, never your name or your numbers, and only when at least 5 people are counted."],
        [<><strong>Your track record in numbers:</strong> how many applications you sent and how many reached each stage, your interview rounds by result, your activities by type, active days and streaks, worked out from the records above.</>,
          "So the people who run JobTracker can see how job searches are going, find who might need help, and improve JobTracker. They see these numbers with your name and email on the admin page."],
        [<><strong>Your resumes:</strong> their names, the files you upload, their text, and earlier versions of that text.</>,
          "To keep them in one place, match them to jobs, and show which version brings replies."],
        [<><strong>Portal logins you choose to save:</strong> the email or username and password you use on job sites.</>,
          "So you can look them up. Passwords are encrypted with AES-256-GCM before they are stored, are never included in exports, and are never shown to AI agents."],
        [<><strong>Job profile and saved answers:</strong> current and expected salary, notice period, experience, locations, skills, links, and your answers to common application questions.</>,
          "To help you fill in job applications quickly, and to share with an AI agent only if you connect one."],
        [<><strong>AI connections:</strong> the name of each app you connect, a hashed access key, and a log of what each agent read or changed.</>,
          "So you control which agents can act for you and can see what they did."],
        [<><strong>Security log:</strong> when you sign up, sign in, agree to this notice, download a backup or delete your account, with your IP address and browser or device.</>,
          "To protect your account and investigate misuse. The DPDP Rules require us to keep it for one year."],
        [<><strong>Privacy choices:</strong> when you agreed to this notice and which version, and your nominee&rsquo;s name and email if you add one.</>,
          "To show we have your consent and to act on your nominee's requests."],
        [<><strong>Plan:</strong> whether you are on the Free or Premium plan, and any request you make for Premium.</>,
          "To give you the features in your plan."],
        [<><strong>Messages you send us</strong> through the privacy contact form: your name, email and message (anyone can use it, with or without an account).</>,
          "To answer you and keep a record of how we handled your request."],
      ]} />
      <p className="mt-3">We don&rsquo;t collect anything else: no phone contacts, no location, no advertising or analytics trackers.</p>

      <H id="others">3. Other people&rsquo;s details you add</H>
      <p className="mt-3">
        If you save the name, email or LinkedIn link of a recruiter, an interviewer or someone who could refer you, or notes about them, we keep it only so you can see it. Please add
        only what you need. Anyone whose details are in JobTracker can reach us through {mail} to have them corrected or removed.
      </p>

      <H id="never">4. What we never do</H>
      <p className="mt-3">We don&rsquo;t sell your data, use it for advertising, share it with employers or recruiters, or use it to train AI models.</p>

      <H id="sharing">5. Who else handles your data</H>
      <ul className={ul}>
        <li><strong className="text-foreground">Supabase</strong> (database), servers in Tokyo, Japan: stores everything listed above.</li>
        <li><strong className="text-foreground">Vercel</strong> (hosting), mainly in the United States: runs the website and the app&rsquo;s server, and keeps short-lived request logs.</li>
        <li><strong className="text-foreground">Google</strong>, only if you choose &ldquo;Continue with Google&rdquo;: Google tells us your name, email, account ID and profile picture.</li>
        <li><strong className="text-foreground">AI apps you connect</strong> (for example Claude), only after you approve them: they can read your profile and applications and, if you allow it, add or update applications. Disconnect them any time in Settings › AI connections.</li>
      </ul>
      <p className="mt-3">
        Within JobTracker, the operator&rsquo;s admin page shows account details (name, email, plan, sign-up and last sign-in
        dates, number of applications), your track record in numbers (section 2) and the requests people send us. It never shows
        your companies, roles, notes, salaries, interview questions or saved passwords.
        Career-portal icons are fetched by our server, so your browser doesn&rsquo;t contact Google for them.
      </p>
      <p className="mt-3">
        The JobTracker Android app and Chrome extension talk only to JobTracker&rsquo;s server. The extension reads a job page only when
        you click its icon. Your data is stored and processed outside India, which the DPDP Act allows (section 16); these providers
        handle it under their data processing terms.
      </p>

      <H id="cookies">6. Cookies and storage on your device</H>
      <p className="mt-3">
        One sign-in cookie (<code>cq_session</code>): up to 30 days with &ldquo;Remember me&rdquo;, otherwise until you close the
        browser. With &ldquo;Remember me&rdquo;, a second cookie (<code>cq_accounts</code>, up to 30 days) lists the accounts saved on
        that device (name and email, never a password) so you can switch back in one click; remove an account from the sign-in page
        at any time. Short-lived cookies are used while you sign in with Google. No advertising or analytics cookies. The Android app keeps your sign-in in the phone&rsquo;s secure storage.
      </p>

      <H id="retention">7. How long we keep it</H>
      <ul className={ul}>
        <li>While your account exists, we keep your data so the tracker works.</li>
        <li>When you delete your account, everything is erased from our live database at once. Copies in our database host&rsquo;s automatic backups disappear as those backups expire, within 7 days.</li>
        <li>The security log is kept for one year after each event, as the DPDP Rules require, and then erased, even if you have deleted your account.</li>
        <li>Messages sent through the contact form are kept for one year after we close them.</li>
        <li>To stop password guessing we count recent sign-in attempts per IP address and email, stored only as one-way hashes and deleted within a day.</li>
      </ul>

      <H id="security">8. How we protect it</H>
      <p className="mt-3">
        Encryption in transit (HTTPS) and at rest; saved portal passwords encrypted separately; database row-level security so each
        record can be read only by its owner; access keys stored only as hashes; and a one-year security log. If a breach affects your
        data, we will tell you without delay what happened, what it means for you and what we are doing about it, and we will report it
        to the Data Protection Board of India as the law requires.
      </p>

      <H id="rights">9. Your rights</H>
      <ul className={ul}>
        <li><strong className="text-foreground">Withdraw consent:</strong> delete your account in Settings › Privacy at any time; it&rsquo;s as easy as signing up. You can also disconnect AI apps on their own. Withdrawing doesn&rsquo;t undo processing done before it.</li>
        <li><strong className="text-foreground">Access:</strong> download a full copy of your data in Settings › Privacy or Settings › Data. This notice lists everyone we share data with.</li>
        <li><strong className="text-foreground">Correction:</strong> edit anything directly in the app, or ask us.</li>
        <li><strong className="text-foreground">Erasure:</strong> delete your account, or ask us to delete specific data.</li>
        <li><strong className="text-foreground">Nomination:</strong> name someone in Settings › Privacy who can use these rights for you if you die or can&rsquo;t act yourself.</li>
        <li><strong className="text-foreground">Grievances:</strong> reach us through {mail}. We reply within {RESPONSE_DAYS} days (the DPDP Rules allow at most 90). If you aren&rsquo;t satisfied with our answer, you can complain to the Data Protection Board of India; <a href={BOARD_URL} className="underline underline-offset-4" rel="noopener noreferrer" target="_blank">meity.gov.in</a> explains how.</li>
      </ul>
      <p className="mt-3">
        Your duties under the DPDP Act (section 15): give accurate information, don&rsquo;t impersonate anyone, and don&rsquo;t file false
        or frivolous complaints.
      </p>

      <H id="children">10. Children</H>
      <p className="mt-3">
        JobTracker is only for people aged 18 or over. Don&rsquo;t sign up if you are under 18. If we learn that a child has an account, we
        will delete it.
      </p>

      <H id="changes">11. Changes to this notice</H>
      <p className="mt-3">If we change what we collect or why, we&rsquo;ll update this notice and its date, and ask you to agree again before you continue.</p>

      <H id="language">12. Language</H>
      <p className="mt-3">
        This notice is available in English and Hindi. For another language listed in the Eighth Schedule to the Constitution, reach us
        through {mail} and we&rsquo;ll send it to you.
      </p>
    </article>
  );
}

function NoticeHi({ contact }: { contact: Contact }) {
  const mail = <Mail email={contact.email} missing="इस पेज के अंत में दिए संपर्क फ़ॉर्म" />;
  return (
    <article lang="hi" className="text-[15px] leading-7 text-muted-foreground">
      <h1 className="text-3xl font-bold tracking-tight text-foreground">गोपनीयता सूचना</h1>
      <p className="mt-2 text-sm">लागू: {PRIVACY_NOTICE_DATE_HI} · संस्करण {PRIVACY_NOTICE_VERSION}</p>
      <p className="mt-6">
        JobTracker आपकी नौकरी की तलाश को ट्रैक करने में मदद करता है। यह सूचना सरल शब्दों में बताती है कि हम आपका कौन-सा व्यक्तिगत
        डाटा लेते हैं, क्यों लेते हैं, उसे और कौन संभालता है, हम उसे कितने समय तक रखते हैं, और डिजिटल व्यक्तिगत डाटा संरक्षण
        अधिनियम, 2023 (DPDP अधिनियम) तथा DPDP नियम, 2025 के तहत आपके क्या अधिकार हैं। हम आपका डाटा केवल आपकी सहमति से प्रोसेस
        करते हैं। यह सहमति आप खाता बनाते समय देते हैं और कभी भी वापस ले सकते हैं।
      </p>

      <H id="who">1. हम कौन हैं</H>
      <p className="mt-3">
        JobTracker का संचालन {contact.operator ?? "इसके संचालक"} (&ldquo;हम&rdquo;) करते हैं। DPDP अधिनियम के तहत आपके डाटा के लिए हम डाटा
        न्यासी (Data Fiduciary) हैं। अपने डाटा से जुड़े किसी भी सवाल के लिए {mail} का इस्तेमाल करें।
      </p>

      <H id="what">2. हम क्या लेते हैं और क्यों</H>
      <DataList what="डाटा" why="क्यों ज़रूरी है" rows={[
        [<><strong>खाता:</strong> आपका नाम, ईमेल पता और पासवर्ड (केवल bcrypt हैश के रूप में सहेजा जाता है)। Google से साइन इन करने पर आपकी Google खाता ID और प्रोफ़ाइल फ़ोटो का लिंक भी।</>,
          "आपका खाता बनाने, आपको साइन इन कराने और यह दिखाने के लिए कि कौन साइन इन है।"],
        [<><strong>सेटिंग्स:</strong> टाइम ज़ोन, जॉब ट्रैक, लक्ष्य और रिमाइंडर के विकल्प।</>,
          "आपकी स्ट्रीक गिनने और सही समय पर रिमाइंडर देने के लिए।"],
        [<><strong>आपके दर्ज किए नौकरी-खोज रिकॉर्ड:</strong> आवेदन (कंपनी, पद, लिंक, स्थान, स्थिति, तारीखें, वेतन के आंकड़े, नोट्स), वेतन के प्रस्ताव और वेतन सीमाएँ, इंटरव्यू राउंड और उनमें पूछे गए सवाल, गतिविधियाँ, दैनिक कार्य, LinkedIn और Naukri प्रोफ़ाइल के आंकड़े, आपकी अपनी LinkedIn पोस्ट, उनके आंकड़े और ड्राफ़्ट, और करियर पोर्टल।</>,
          "आपका ट्रैकर, कैलेंडर, एनालिटिक्स और रिमाइंडर चलाने के लिए।"],
        [<><strong>साल के कुल आंकड़े:</strong> आपने कितने आवेदन भेजे और कितनी कंपनियों में, आपके इंटरव्यू, सक्रिय दिन, सबसे व्यस्त दिन और सबसे लंबी स्ट्रीक, जो ऊपर दिए रिकॉर्ड से गिने जाते हैं।</>,
          "दिसंबर के आखिरी हफ़्ते में आपको यह दिखाने के लिए कि JobTracker के दूसरे यूज़र्स की तुलना में आपका साल कैसा रहा। दूसरों को केवल यह दिखता है कि कितने लोगों ने उनके बराबर या उनसे ज़्यादा किया, आपका नाम या आपके आंकड़े कभी नहीं, और वह भी तभी जब कम से कम 5 लोग गिने गए हों।"],
        [<><strong>आंकड़ों में आपकी प्रगति:</strong> आपने कितने आवेदन भेजे और कितने किस चरण तक पहुँचे, नतीजे के हिसाब से इंटरव्यू राउंड, प्रकार के हिसाब से गतिविधियाँ, सक्रिय दिन और स्ट्रीक, जो ऊपर दिए रिकॉर्ड से गिने जाते हैं।</>,
          "ताकि JobTracker चलाने वाले लोग देख सकें कि नौकरी की खोज कैसी चल रही है, किसे मदद चाहिए, और JobTracker को बेहतर बना सकें। एडमिन पेज पर ये आंकड़े आपके नाम और ईमेल के साथ दिखते हैं।"],
        [<><strong>आपके रिज़्यूमे:</strong> उनके नाम, आपकी अपलोड की गई फ़ाइलें, उनका टेक्स्ट और उस टेक्स्ट के पुराने संस्करण।</>,
          "ताकि आप उन्हें एक जगह रख सकें, नौकरियों से मिला सकें और देख सकें कि किस संस्करण पर जवाब आते हैं।"],
        [<><strong>पोर्टल लॉगिन जिन्हें आप सहेजना चुनते हैं:</strong> जॉब साइटों पर इस्तेमाल होने वाला ईमेल या यूज़रनेम और पासवर्ड।</>,
          "ताकि आप उन्हें देख सकें। पासवर्ड सहेजने से पहले AES-256-GCM से एन्क्रिप्ट होते हैं, किसी एक्सपोर्ट में शामिल नहीं होते, और AI एजेंटों को कभी नहीं दिखाए जाते।"],
        [<><strong>जॉब प्रोफ़ाइल और सहेजे गए उत्तर:</strong> वर्तमान और अपेक्षित वेतन, नोटिस अवधि, अनुभव, स्थान, कौशल, लिंक, और आवेदन के आम सवालों के आपके उत्तर।</>,
          "नौकरी के आवेदन जल्दी भरने में मदद के लिए, और AI एजेंट के साथ साझा करने के लिए — केवल तभी जब आप कोई एजेंट जोड़ें।"],
        [<><strong>AI कनेक्शन:</strong> हर जोड़े गए ऐप का नाम, एक हैश की हुई एक्सेस कुंजी, और हर एजेंट ने क्या पढ़ा या बदला उसका लॉग।</>,
          "ताकि आप तय कर सकें कि कौन-से एजेंट आपके लिए काम करें, और देख सकें कि उन्होंने क्या किया।"],
        [<><strong>सुरक्षा लॉग:</strong> आप कब साइन अप या साइन इन करते हैं, इस सूचना से सहमत होते हैं, बैकअप डाउनलोड करते हैं या खाता हटाते हैं — आपके IP पते और ब्राउज़र या डिवाइस के साथ।</>,
          "आपके खाते की सुरक्षा और दुरुपयोग की जाँच के लिए। DPDP नियमों के अनुसार इसे एक वर्ष तक रखना ज़रूरी है।"],
        [<><strong>गोपनीयता विकल्प:</strong> आपने इस सूचना के किस संस्करण पर कब सहमति दी, और अगर आप नॉमिनी जोड़ते हैं तो उनका नाम और ईमेल।</>,
          "यह दिखाने के लिए कि हमारे पास आपकी सहमति है, और आपके नॉमिनी के अनुरोध पूरे करने के लिए।"],
        [<><strong>प्लान:</strong> आप Free प्लान पर हैं या Premium पर, और Premium के लिए आपका कोई अनुरोध।</>,
          "आपके प्लान की सुविधाएँ देने के लिए।"],
        [<><strong>आपके भेजे संदेश</strong> (गोपनीयता संपर्क फ़ॉर्म से): आपका नाम, ईमेल और संदेश (खाता हो या न हो, कोई भी इसका इस्तेमाल कर सकता है)।</>,
          "आपको जवाब देने और यह रिकॉर्ड रखने के लिए कि हमने आपका अनुरोध कैसे निपटाया।"],
      ]} />
      <p className="mt-3">इसके अलावा हम कुछ नहीं लेते: न फ़ोन के संपर्क, न लोकेशन, न विज्ञापन या एनालिटिक्स ट्रैकर।</p>

      <H id="others">3. दूसरों की जानकारी जो आप जोड़ते हैं</H>
      <p className="mt-3">
        अगर आप किसी रिक्रूटर, इंटरव्यूअर या आपको रेफ़र कर सकने वाले व्यक्ति का नाम, ईमेल या LinkedIn लिंक, या उनके बारे में नोट्स सहेजते हैं, तो हम उसे केवल इसलिए रखते हैं ताकि आप उसे देख
        सकें। कृपया केवल उतनी ही जानकारी जोड़ें जितनी ज़रूरी हो। जिस किसी की जानकारी JobTracker में है, वह उसे सुधरवाने या हटवाने के
        लिए {mail} पर लिख सकता है।
      </p>

      <H id="never">4. हम क्या कभी नहीं करते</H>
      <p className="mt-3">हम आपका डाटा न बेचते हैं, न विज्ञापन के लिए इस्तेमाल करते हैं, न नियोक्ताओं या रिक्रूटरों से साझा करते हैं, और न ही AI मॉडल को प्रशिक्षित करने में लगाते हैं।</p>

      <H id="sharing">5. आपका डाटा और कौन संभालता है</H>
      <ul className={ul}>
        <li><strong className="text-foreground">Supabase</strong> (डाटाबेस), सर्वर टोक्यो, जापान में: ऊपर बताई गई सारी जानकारी यहीं संग्रहीत होती है।</li>
        <li><strong className="text-foreground">Vercel</strong> (होस्टिंग), मुख्यतः संयुक्त राज्य अमेरिका में: वेबसाइट और ऐप का सर्वर चलाता है, और अनुरोधों के अल्पकालिक लॉग रखता है।</li>
        <li><strong className="text-foreground">Google</strong>, केवल तब जब आप &ldquo;Continue with Google&rdquo; चुनते हैं: Google हमें आपका नाम, ईमेल, खाता ID और प्रोफ़ाइल फ़ोटो बताता है।</li>
        <li><strong className="text-foreground">AI ऐप जिन्हें आप जोड़ते हैं</strong> (जैसे Claude), केवल आपकी अनुमति के बाद: वे आपकी प्रोफ़ाइल और आवेदन पढ़ सकते हैं और, आपकी अनुमति हो तो, आवेदन जोड़ या अपडेट कर सकते हैं। Settings › AI connections में इन्हें कभी भी डिस्कनेक्ट करें।</li>
      </ul>
      <p className="mt-3">
        JobTracker के भीतर, संचालक का एडमिन पेज खाते की जानकारी (नाम, ईमेल, प्लान, साइन-अप और पिछले साइन-इन की तारीखें, आवेदनों की
        संख्या), आंकड़ों में आपकी प्रगति (भाग 2) और लोगों के भेजे अनुरोध दिखाता है, लेकिन आपकी कंपनियाँ, पद, नोट्स, वेतन, इंटरव्यू के सवाल या सहेजे गए पासवर्ड कभी नहीं। करियर पोर्टल के आइकन हमारा सर्वर
        लाता है, इसलिए आपका ब्राउज़र इनके लिए Google से संपर्क नहीं करता।
      </p>
      <p className="mt-3">
        JobTracker का Android ऐप और Chrome एक्सटेंशन केवल JobTracker के सर्वर से बात करते हैं। एक्सटेंशन किसी जॉब पेज को तभी पढ़ता है जब
        आप उसके आइकन पर क्लिक करते हैं। आपका डाटा भारत के बाहर संग्रहीत और प्रोसेस होता है, जिसकी DPDP अधिनियम (धारा 16) अनुमति देता
        है; ये प्रदाता इसे अपनी डाटा प्रोसेसिंग शर्तों के तहत संभालते हैं।
      </p>

      <H id="cookies">6. कुकीज़ और आपके डिवाइस पर संग्रहण</H>
      <p className="mt-3">
        एक साइन-इन कुकी (<code>cq_session</code>): &ldquo;मुझे याद रखें&rdquo; चुनने पर अधिकतम 30 दिन, वरना ब्राउज़र बंद करने तक।
        &ldquo;मुझे याद रखें&rdquo; चुनने पर एक दूसरी कुकी (<code>cq_accounts</code>, अधिकतम 30 दिन) उस डिवाइस पर सहेजे गए खातों की सूची
        रखती है (नाम और ईमेल, पासवर्ड कभी नहीं) ताकि आप एक क्लिक में वापस जा सकें; साइन-इन पेज से किसी भी समय खाता हटा सकते हैं।
        Google से साइन इन करते समय अल्पकालिक कुकीज़ इस्तेमाल होती हैं। कोई विज्ञापन या एनालिटिक्स कुकी नहीं। Android ऐप आपका साइन-इन फ़ोन के सुरक्षित स्टोरेज में रखता है।
      </p>

      <H id="retention">7. हम डाटा कितने समय तक रखते हैं</H>
      <ul className={ul}>
        <li>जब तक आपका खाता है, हम आपका डाटा रखते हैं ताकि ट्रैकर काम करे।</li>
        <li>खाता हटाने पर सब कुछ हमारे लाइव डाटाबेस से तुरंत मिट जाता है। डाटाबेस होस्ट के स्वचालित बैकअप में मौजूद प्रतियाँ उन बैकअप की अवधि खत्म होने पर, 7 दिनों के भीतर, मिट जाती हैं।</li>
        <li>सुरक्षा लॉग, DPDP नियमों के अनुसार, हर घटना के बाद एक वर्ष तक रखा जाता है और फिर मिटा दिया जाता है, भले ही आपने खाता हटा दिया हो।</li>
        <li>संपर्क फ़ॉर्म से भेजे गए संदेश, अनुरोध बंद होने के बाद एक वर्ष तक रखे जाते हैं।</li>
        <li>पासवर्ड का अनुमान लगाने से रोकने के लिए हम हाल के साइन-इन प्रयासों को IP पते और ईमेल के हिसाब से गिनते हैं; ये केवल वन-वे हैश के रूप में रखे जाते हैं और एक दिन के भीतर मिटा दिए जाते हैं।</li>
      </ul>

      <H id="security">8. हम इसे कैसे सुरक्षित रखते हैं</H>
      <p className="mt-3">
        ट्रांज़िट (HTTPS) और स्टोरेज दोनों में एन्क्रिप्शन; सहेजे गए पोर्टल पासवर्ड अलग से एन्क्रिप्ट; डाटाबेस की row-level security, ताकि हर
        रिकॉर्ड केवल उसका मालिक पढ़ सके; एक्सेस कुंजियाँ केवल हैश के रूप में; और एक वर्ष का सुरक्षा लॉग। अगर किसी उल्लंघन (breach) से
        आपका डाटा प्रभावित होता है, तो हम बिना देरी आपको बताएँगे कि क्या हुआ, आप पर इसका क्या असर है और हम क्या कर रहे हैं, और कानून के
        अनुसार भारतीय डाटा संरक्षण बोर्ड को इसकी सूचना देंगे।
      </p>

      <H id="rights">9. आपके अधिकार</H>
      <ul className={ul}>
        <li><strong className="text-foreground">सहमति वापस लेना:</strong> Settings › Privacy में कभी भी अपना खाता हटाएँ; यह साइन अप करने जितना ही आसान है। AI ऐप को आप अलग से भी डिस्कनेक्ट कर सकते हैं। सहमति वापस लेने से पहले हो चुकी प्रोसेसिंग पर असर नहीं पड़ता।</li>
        <li><strong className="text-foreground">जानकारी पाना:</strong> Settings › Privacy या Settings › Data में अपने डाटा की पूरी प्रति डाउनलोड करें। यह सूचना उन सभी की सूची देती है जिनके साथ हम डाटा साझा करते हैं।</li>
        <li><strong className="text-foreground">सुधार:</strong> ऐप में कुछ भी सीधे बदलें, या हमसे कहें।</li>
        <li><strong className="text-foreground">मिटाना:</strong> अपना खाता हटाएँ, या हमसे कोई खास जानकारी मिटाने को कहें।</li>
        <li><strong className="text-foreground">नामांकन:</strong> Settings › Privacy में किसी को नॉमिनी बनाएँ, जो आपकी मृत्यु या असमर्थता की स्थिति में आपकी ओर से ये अधिकार इस्तेमाल कर सके।</li>
        <li><strong className="text-foreground">शिकायत:</strong> {mail} पर लिखें। हम {RESPONSE_DAYS} दिनों के भीतर जवाब देते हैं (DPDP नियम अधिकतम 90 दिन की अनुमति देते हैं)। हमारे जवाब से संतुष्ट न हों, तो आप भारतीय डाटा संरक्षण बोर्ड में शिकायत कर सकते हैं; तरीका <a href={BOARD_URL} className="underline underline-offset-4" rel="noopener noreferrer" target="_blank">meity.gov.in</a> पर देखें।</li>
      </ul>
      <p className="mt-3">
        DPDP अधिनियम (धारा 15) के तहत आपके कर्तव्य: सही जानकारी दें, किसी और का रूप न धरें, और झूठी या तुच्छ शिकायतें दर्ज न करें।
      </p>

      <H id="children">10. बच्चे</H>
      <p className="mt-3">
        JobTracker केवल 18 वर्ष या उससे अधिक आयु के लोगों के लिए है। अगर आपकी आयु 18 वर्ष से कम है, तो साइन अप न करें। अगर हमें पता चलता है
        कि किसी बच्चे का खाता है, तो हम उसे हटा देंगे।
      </p>

      <H id="changes">11. इस सूचना में बदलाव</H>
      <p className="mt-3">अगर हम यह बदलते हैं कि क्या लेते हैं या क्यों, तो हम यह सूचना और इसकी तारीख अपडेट करेंगे, और आगे बढ़ने से पहले आपसे फिर से सहमति माँगेंगे।</p>

      <H id="language">12. भाषा</H>
      <p className="mt-3">
        यह सूचना अंग्रेज़ी और हिंदी में उपलब्ध है। संविधान की आठवीं अनुसूची की किसी अन्य भाषा में चाहिए, तो {mail} पर लिखें, हम आपको भेज
        देंगे। अंग्रेज़ी और हिंदी संस्करणों में कोई अंतर हो, तो अंग्रेज़ी संस्करण मान्य होगा।
      </p>
    </article>
  );
}

/** The few lines shown on the consent step, above the "I agree" box. `updated`: they agreed to an earlier notice. */
export function NoticeSummary({ contactEmail, updated }: { contactEmail: string | null; updated?: boolean }) {
  return (
    <ul className="space-y-2.5 text-sm text-muted-foreground">
      {updated && <li><strong className="text-foreground">What changed:</strong> {PRIVACY_NOTICE_CHANGES}</li>}
      <li><strong className="text-foreground">What we keep:</strong> your account details, the job-search records you enter (applications, portals, interviews, notes, salary figures), your resumes, your job profile and saved answers, and a one-year log of sign-ins.</li>
      <li><strong className="text-foreground">Why:</strong> only to run your tracker and reminders, show how your year compares with other users (totals only, never your name or numbers), let the people who run JobTracker see how your search is going in numbers, and run any AI connections you turn on. No ads, no selling, no AI training.</li>
      <li><strong className="text-foreground">Where:</strong> stored by Supabase (Tokyo) and served by Vercel (US). Google only if you sign in with Google.</li>
      <li><strong className="text-foreground">Your control:</strong> download, correct or delete everything at any time in Settings › Privacy. Deleting takes effect at once.</li>
      <li><strong className="text-foreground">Questions or complaints:</strong> {contactEmail ?? "use the contact form on the privacy notice page"}. We reply within {RESPONSE_DAYS} days.</li>
    </ul>
  );
}
