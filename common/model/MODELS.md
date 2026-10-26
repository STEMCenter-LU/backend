### Models
Mongoose models shared by every service. Each file exports its enums (`as const` + type) and the model.
Ids for catalogue data are readable slugs, everything people create uses ObjectIds.

| Model | File | For | Notes |
|---|---|---|---|
| School | school.ts | FR-01, NFR-05 | `_id` slug (`lakehead-university`), `emailDomains` decide who can register |
| Program | program.ts | US-07 | `_id` slug (`computer-science-hbsc`), same ids as the frontend's program bank |
| Course | course.ts | US-07 | `_id` `<school>:<code>` (`lakehead-university:comp-3415`), `electiveTypes` A–E is the "course type" filter, virtual `code` ("COMP 3415") |
| User | user.ts | US-01, US-12 | `school`/`program`/`courses` reference the slugs above, `rating` is kept up to date by Review |
| Listing | listing.ts | US-02–05, US-07 | price in whole cents, max 8 images, text index on title/description/isbn; sold/deleted/removed are kept for seller profiles |
| Conversation | conversation.ts | US-06, US-08 | one per buyer per listing, `buyerLastReadAt`/`sellerLastReadAt` give unread state |
| Message | message.ts | US-06, US-11 | text and/or image, a removed message keeps its row but hides its content |
| Notification | notification.ts | US-08 | `readAt` unset => unread, dropped after 90 days |
| Review | review.ts | US-09, US-13, US-12 | one per reviewer per sold listing, saving/hiding/deleting one recalculates the reviewee's `User.rating` |
| Report | report.ts | US-11 | `targetType` Message/Listing/User (+ `imageUrl` for one listing image), one open report per person per target |
| Session, EmailToken | session.ts, emailToken.ts | auth | hashed tokens, expire on their own |

Rules the routes still need to enforce (a schema can't see who's asking):
- only the seller can edit or delete a listing (US-04), only the buyer can start a chat on it (US-06)
- only a sold listing's seller and buyer can review each other, and only the other one
- a listing's `school` comes from its seller, never from the request body
- sanitize text before storing or displaying it (NFR-03)
