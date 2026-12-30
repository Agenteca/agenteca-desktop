# Microsoft Store

[`whats-new.json`](whats-new.json) holds “What's new in this version”, in the five languages of the page of
the app in the [Microsoft Store](https://apps.microsoft.com/detail/9N9VZLNL2TT5): 1,500 characters at most in
each language. Write it for people who use the app, and change `version` with it, before the tag of a release.

Once the release is out, _Actions > Microsoft Store > Run workflow_ sends it:

1. with the version only, to check the package, the notes and the state of the Store: nothing is sent;
2. with “Submit it”, to submit the version. Microsoft then checks it, for one to three days, and publishes it.

The rest of the page (texts, pictures, age ratings) is copied from the version already in the Store. To change
it, make the submission in Partner Center instead: a submission started by this workflow must not be edited
there, and the workflow stops when a submission is already open.

The workflow reads three secrets of the environment `microsoft-store`: `STORE_TENANT_ID`, `STORE_CLIENT_ID` and
`STORE_CLIENT_SECRET`, the key of a Microsoft Entra application added to Partner Center (_Account settings >
User management > Microsoft Entra applications_). The key expires: Partner Center shows the date.
