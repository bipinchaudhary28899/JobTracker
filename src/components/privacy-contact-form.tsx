"use client";

import { useActionState } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { NativeSelect } from "@/components/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { type PrivacyState, sendPrivacyRequest } from "@/lib/privacy-actions";

const T = {
  en: {
    name: "Your name", email: "Your email", kind: "What is this about?", message: "Message", send: "Send",
    sent: "Thanks. We've got your message and will reply by email within 30 days.",
    kinds: { question: "A question", access: "A copy of my data", correction: "Correcting my data", erasure: "Deleting my data", nomination: "A nominee", grievance: "A complaint", other: "Something else" },
    placeholder: "Tell us what you need. If it's about an account, include its email address.",
  },
  hi: {
    name: "आपका नाम", email: "आपका ईमेल", kind: "यह किस बारे में है?", message: "संदेश", send: "भेजें",
    sent: "धन्यवाद। हमें आपका संदेश मिल गया है; हम 30 दिनों के भीतर ईमेल से जवाब देंगे।",
    kinds: { question: "कोई सवाल", access: "मेरे डाटा की प्रति", correction: "मेरा डाटा सुधारना", erasure: "मेरा डाटा मिटाना", nomination: "नॉमिनी", grievance: "शिकायत", other: "कुछ और" },
    placeholder: "बताएँ कि आपको क्या चाहिए। अगर यह किसी खाते के बारे में है, तो उसका ईमेल पता लिखें।",
  },
} as const;

export function PrivacyContactForm({ lang }: { lang: "en" | "hi" }) {
  const [state, action, pending] = useActionState<PrivacyState, FormData>(sendPrivacyRequest, undefined);
  const t = T[lang];
  const fe = state?.fieldErrors ?? {};
  if (state?.ok)
    return <p className="mt-4 flex items-start gap-2 text-sm" lang={lang}><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" /> {t.sent}</p>;
  const err = (k: string) => fe[k]?.map((e) => <p key={e} className="text-xs text-destructive">{e}</p>);
  return (
    <form action={action} className="mt-4 space-y-4" lang={lang}>
      {/* Honeypot: hidden from people, filled by bots. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website <input name="website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5"><Label htmlFor="pr-name">{t.name}</Label><Input id="pr-name" name="name" autoComplete="name" maxLength={120} required />{err("name")}</div>
        <div className="space-y-1.5"><Label htmlFor="pr-email">{t.email}</Label><Input id="pr-email" name="email" type="email" autoComplete="email" required />{err("email")}</div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pr-kind">{t.kind}</Label>
        <NativeSelect id="pr-kind" name="kind" defaultValue="question">
          {Object.entries(t.kinds).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </NativeSelect>
        {err("kind")}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pr-message">{t.message}</Label>
        <Textarea id="pr-message" name="message" rows={5} maxLength={4000} placeholder={t.placeholder} required />
        {err("message")}
      </div>
      {state?.error && <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{state.error}</p>}
      <Button type="submit" disabled={pending}>{pending && <Loader2 className="animate-spin" />} {t.send}</Button>
    </form>
  );
}
