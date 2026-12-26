import React, { useEffect, useRef, useState } from 'react';

/** Search field that calls `onSearch` shortly after the user stops typing. */
export default function SearchInput({ value, onSearch, ...input }) {
  const [text, setText] = useState(value);
  const applied = useRef(value);
  const latest = useRef(onSearch);
  latest.current = onSearch;

  // Changed without typing, for example with the browser's Back button
  useEffect(() => {
    if (value !== applied.current) {
      applied.current = value;
      setText(value);
    }
  }, [value]);

  useEffect(() => {
    const search = text.trim();
    if (search === applied.current) return undefined;
    const timer = setTimeout(() => {
      applied.current = search;
      latest.current(search);
    }, 300);
    return () => clearTimeout(timer);
  }, [text]);

  return (
    <input type="search" className="ui-input" maxLength={200} {...input}
      value={text} onChange={(event) => setText(event.target.value)} />
  );
}
