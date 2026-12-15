'use strict';
// Bookmarks and older portal scripts may still use the former privacy-only URL.
const next=OPTSCHTerms.safeNext(new URL(location.href).searchParams.get('next'),location.origin);
location.replace('../voorwaarden/akkoord.html?next='+encodeURIComponent(next));
