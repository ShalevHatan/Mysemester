// Plain module (not 'use client'): server components read these as strings.

/** The page heading: always rendered, so focus can land on it whatever an action changed. */
export const PAGE_HEADING_ID = 'sources-title';
/** The source card heading: rendered while a source exists. */
export const CARD_HEADING_ID = 'source-title';
/** The Yedion section heading: rendered whether or not the Yedion is connected. */
export const YEDION_HEADING_ID = 'yedion-title';
/** The course match list heading: rendered while a course waits for a match. */
export const MATCH_HEADING_ID = 'match-title';
