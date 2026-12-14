# Security and privacy

Family Archive is designed for public reading with code-gated editing. Records, originals, exports, document review findings and before/after audit values can be public. Do not upload material you need to keep confidential on a publicly reachable deployment. Selecting a family name is attribution, not proof of identity.

Use HTTPS in front of an internet-facing server. Keep the editing code and owner token private, retain filesystem permissions on `data/`, and back up originals with the database. The default listener is loopback. The static demo has no editing credentials and performs no server writes.

For a suspected vulnerability, use the repository's private vulnerability reporting option if available. Otherwise contact the maintainer through their GitHub profile to arrange private disclosure. Do not include credentials or real family records in a public issue. This volunteer project offers no guaranteed response or support period.
