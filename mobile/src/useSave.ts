import { useState } from "react";
import { ApiError, errorMessage } from "./api";
import { useToast } from "./components/ui";

/** Runs a form's save or delete: shows a toast when it works, and keeps the problems for the form when it doesn't. */
export function useSave(onDone: () => void) {
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string[]>>({});
  const run = async (call: () => Promise<unknown>, done: string) => {
    setSaving(true);
    setMessage(null);
    setFields({});
    try {
      await call();
      toast(done, "success");
      onDone();
    } catch (e) {
      setMessage(errorMessage(e, "Couldn't save that."));
      if (e instanceof ApiError && e.fieldErrors) setFields(e.fieldErrors);
    } finally {
      setSaving(false);
    }
  };
  return { saving, message, err: (field: string) => fields[field]?.[0], run };
}
