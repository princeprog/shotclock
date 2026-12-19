# Shotclock privacy impact assessment for the Philippine pilot

**Working draft · 19 December 2026 · 2026-12-19-draft.2**

The local trial uses synthetic records. The organizer and the Shotclock operator still need to identify the parties, document the grounds for processing, approve the retention schedule and have the notices and agreement reviewed before using real player records. This assessment covers an adult league and a youth league. Revisit it before introducing another purpose, recipient or location.

## Who decides and who acts

The proposed division of responsibilities assumes that the organizer determines eligibility, roster use and publication. It would act as the personal information controller for those activities. Shotclock would process league data on the organizer’s instructions. For its own account security, invitation history and service administration the operator should assess its independent controller responsibilities. Document any different arrangement in the signed organizer agreement. Assign a named privacy contact and escalation path on both sides.

| Purpose and data | Who can use it | Basis and action to validate |
| --- | --- | --- |
| Accounts, verification, invitations, sign-in sessions and actions | Account holder, authorized support and security personnel | Review contract necessity and applicable legal duties. Document a balancing test for any reliance on legitimate interests. |
| Eligibility and competition records, including name, birth date, age division, roster, jersey and participation | Authorized organizer personnel and assigned officials within their duties | Establish necessity for each field. Assess sensitive information under Section 13, including age. Record the applicable exception and appropriate authority before collection. Ask for less data where possible. |
| Identifiable public results, play attribution, leaderboards and venue boards | Anyone with access to the published site or display | Obtain separate, specific, informed and documented permission for the audience and fields. Explain public copying and the withdrawal process. A player can participate with no publication permission. |
| Complaints, identity checks, permission evidence and audit records | The requester for their request history, authorized reviewers for protected notes, and organizers for their own records | Document the duty or other basis for handling the case. Keep only a reference to evidence held securely by the organizer. Keep proof of identity out of free text. |

The terms agreement and notice acknowledgement apply to the person signing in. They grant no rights over a player’s information. Record collection and eligibility authority separately from permission to publish.

## Data flow and safeguards

1. The operator invites an owner. An owner can invite administrators. A league assignment grants only the selected official’s duties. Check assignments before the season and remove them promptly when roles change.
2. The organizer enters rosters and matches. Authorized scorers can queue actions locally. Use assigned, locked devices. Reconcile pending plays before changing operators and clear local site data after sign-out on retired devices. Review device handling with each organizer.
3. Collect publication decisions outside the app using the approved form. Explain the child notice in language the child understands. Check the adult’s identity and authority for a minor. Respect objections and escalate conflicting instructions. Missing age requires guardian authority in the app. If the organizer cannot verify authority, leave publication disabled.
4. In **Player consent**, record the player, season, scope, approved fields, authority, signing date, expiry and evidence reference. Verify the relevant public and venue displays. A new season starts without grants. Reassess when a player reaches adulthood or the evidence changes.
5. On withdrawal, withdraw the grant promptly, review public results, live feeds and connected venue displays, and check for cached content or downstream copies. Team results can remain. Offline devices, screenshots and independent copies may require follow-up outside the service.

## Spreadsheet and print handling

- Before import, verify authority to process the roster, including birth dates. The browser reads the source spreadsheet locally. Review sends the mapped, included rows to the API. An import receipt keeps the request fingerprint and counts for safe retries. Confirm the retention period with the organizer.
- Default to internal copies. Restrict access to league staff who need the data and account for local downloads, browser downloads folders, shared devices and paper copies. Report files exclude birth dates. Document who handles secure disposal.
- For shareable player reports, check current permission for names, statistics and downloadable copies. Check jersey permission separately. Existing publication grants do not authorize downloads by default. Explain that withdrawing permission prevents future inclusion and cannot recall copies already distributed.
- Record and investigate reports sent to the wrong audience using the incident process. Activity logs show requests, so confirm with the organizer whether a copy actually left the device.

## Risk register

| Risk | Initial rating | Controls and remaining action | Responsible party |
| --- | --- | --- | --- |
| A child is identified from results, team context or a unique jersey | High | Publication defaults off. Limit the audience and fields, assess re-identification even after removing names, and withhold individual results where risk remains high. | Organizer |
| Consent is reused, expired or withdrawn | High | Season-specific grants, expiry checks and refreshed public views. Retest with an open spectator page and after a disconnection. | Organizer and operator |
| A staff member retains access after leaving | High | Server-side membership checks, device claim release and activity history. Review separate official assignments and any saved local data. | Owner |
| An unverified requester obtains information or alters someone else’s record | High | Use a known contact or in-person check. Confirm representative authority. Keep internal notes separate from the response. | Reviewer |
| A correction or deletion affects another organization | High | Isolate shared identities, restrict the target and verify the remaining rosters. Separately evaluate any retained game events for indirect identification. | Operator |
| Records outlive their purpose or are copied to another service | High | Inventory recipients, processing locations, access and onward transfers. Approve retention periods, disposal steps, incident procedures and evidence of deletion. | Both parties |

Residual risk is pending review. Record the assessment, date, decision and responsible reviewer for each open item before processing actual records.

## Handling a request

- Accept requests from the account page or through a known organizer channel. A player or guardian can contact the organizer without a Shotclock account. An owner or administrator can relay the request with the affected player selected.
- In Super Admin, open **Privacy requests**. Check identity and representative authority before disclosure or changes. Record the method and decision. Select **All statuses** or the matching status to continue a verified case.
- Review the affected organizations, records, permissions and any lawful retention or dispute. Correct records in the authorized workspace. For access requests, review and deliver the response through a verified channel. Fulfillment and external correspondence require human review.
- Restrict a player when appropriate. Check all public views. For a verified player deletion, review the retention decision before choosing the irreversible anonymization action. It replaces the identity for that organization, clears the jersey and retains linked results. Check remaining information for indirect identification. Request closure is not proof that external copies were erased.
- Record the decision, explanation, response date and review date. Communicate it to the requester, explain escalation rights and track follow-up. Reviewers should use the applicable deadlines confirmed by counsel.

## Retention and review

Review roster and eligibility records at season end, on withdrawal and before reuse. Delete details whose purpose has ended. Record the reason, scope, access limits and next review date for anything retained. Review account records at closure and arrange return or disposal on termination. Agree specific periods for proofs, requests, logs, device queues and backup copies. The app does not automatically perform this entire process.

Before accepting live records, confirm the parties’ legal names, addresses, privacy contacts, incident notification contacts, processors, locations, transfer safeguards, procedures for rights requests, actual retention limits, child-facing wording, public audience and any reporting or registration duties. Record professional approval and replace draft versions consistently in the API and website. Test re-acceptance on an existing account.

## Primary references for review

- [Philippine Data Privacy Act, especially Sections 11–14, 16 and 20–21](https://privacy.gov.ph/data-privacy-act/)
- [National Privacy Commission implementing rules](https://privacy.gov.ph/implementing-rules-regulations-data-privacy-act-2012/)
- [NPC guidelines on consent](https://privacy.gov.ph/wp-content/uploads/2023/11/NPC-Circular-No.-2023-04_Guidelines-on-Consent_07Nov2023.pdf)
- [NPC guidance on child-oriented transparency](https://privacy.gov.ph/wp-content/uploads/2024/12/Advisory-2024.12.17-Guidelines-on-Child-Oriented-Transparency-w-SGD.pdf)
