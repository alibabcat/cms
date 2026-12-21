// Google Analytics settings shared by the root layout (a server component) and
// components/GoogleAnalytics.jsx (a client one). They live here, not in that
// 'use client' file: a server component importing a value from a client module
// gets a client reference, not the value, so GA_TOGGLE reached Partytown's
// `forward` as null and Partytown failed before GA ever loaded.

// The GA4 measurement ID (G-XXXXXXXXXX). Inlined at build time through
// next.config.mjs `env`; without it nothing renders and GA never loads.
export const GA_ID = process.env.NEXT_PUBLIC_GA_ID || ''

// The admin panel is not the public site (same rule as AttributionCapture), and
// /test is a sandbox kept out of Google entirely.
export const UNTRACKED = /^\/(admin|api|test)(\/|$)/

/** Name of the worker-side function that flips GA's kill switch (layout.jsx `forward`). */
export const GA_TOGGLE = 'kiaGaOff'
