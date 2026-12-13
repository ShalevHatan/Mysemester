"use client";

import { useEffect, useLayoutEffect } from "react";

// A next/link, or a redirect() from a Server Action, changes the screen inside one document, and
// Next keeps the last screens a student opened in that document, hidden, so that returning to
// them is instant. That memory must not outlive the student's session: a signed-out page reached
// inside the same document (the session ended, the account was deleted) would otherwise still
// hold their screens in its DOM. So a signed-out page that finds itself in a document that showed
// signed-in screens loads itself again, as a new document with nothing in it.
//
// One flag per browser document (this module is client code; the server never reads it).
let signedInScreensShown = false;

// Signing out in one tab tells the browser's other tabs, so a lab computer does not keep a student's
// screens open in a tab they forgot. The message carries nothing but its name.
const SIGNED_OUT = 'mysemester:signed-out';

/** In the signed-in layout: this document has shown a student's screens. */
export function SignedInDocument() {
  useEffect(() => {
    signedInScreensShown = true;
    if (!('BroadcastChannel' in window)) return;
    const channel = new BroadcastChannel(SIGNED_OUT);
    // The session cookies are already gone, so the login page loads as a new, empty document.
    channel.onmessage = () => window.location.replace('/login');
    return () => channel.close();
  }, []);
  return null;
}

/** On the login page after a sign-out or an account deletion: tell this browser's other tabs. */
export function AnnounceSignOut() {
  useEffect(() => {
    if (!('BroadcastChannel' in window)) return;
    const channel = new BroadcastChannel(SIGNED_OUT);
    channel.postMessage(1);
    channel.close();
  }, []);
  return null;
}

/** On every signed-out page (login, the tests' password form, the demo): start from an empty document. */
export function FreshDocument() {
  // Before paint, so the signed-out page is not shown on top of the old document first.
  useLayoutEffect(() => {
    if (signedInScreensShown) window.location.replace(window.location.href);
  }, []);
  return null;
}
