import { useRef, useState } from 'react';

/**
 * State of a form that is checked before it is saved.
 * `getErrors(form)` returns a message per wrong field. `save(form)` may throw;
 * the server's message, or `failText`, is then `failure` and nothing typed is lost.
 */
export default function useForm({ initial, getErrors, save, failText = 'Could not save. Please try again.' }) {
  const formRef = useRef(null);
  const isSaving = useRef(false); // `saving` changes too late to stop a fast double click
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [saving, setSaving] = useState(false);

  const update = (changes) => {
    const next = { ...form, ...changes };
    setForm(next);
    // Only clears messages while typing. New ones appear after pressing the button.
    const stillWrong = getErrors(next);
    setErrors((current) => Object.fromEntries(Object.entries(current).filter(([name]) => stillWrong[name])));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSaving.current) return;
    const found = getErrors(form);
    setErrors(found);
    setFailure('');
    const [firstWrong] = Object.keys(found);
    if (firstWrong) {
      formRef.current.elements[firstWrong].focus();
      return;
    }
    isSaving.current = true;
    setSaving(true);
    try {
      await save(form);
    } catch (err) {
      // authService throws the server's answer itself
      setFailure(err?.response?.data?.message || (err?.success === false && err.message) || failText);
      isSaving.current = false;
      setSaving(false);
    }
  };

  /** Props for a <Field />. */
  const field = (name) => ({
    name,
    value: form[name],
    error: errors[name],
    disabled: saving,
    onChange: (e) => update({ [name]: e.target.value }),
  });

  return { form, update, field, failure, saving, formProps: { ref: formRef, onSubmit: handleSubmit, noValidate: true } };
}
