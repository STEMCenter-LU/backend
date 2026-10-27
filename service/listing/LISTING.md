### Listing Service Plan
GET     /api/v1/listings             -- gets a list of listings (later with filteration and etc)
GET     /api/v1/listings/:id         -- gets a listing with ID
POST    /api/v1/listings             -- create a new listing
PUT     /api/v1/listings/:id         -- edit a current listing
DELETE  /api/v1/listings/:id         -- delete a listing


POST /api/v1/listing/
requires auth token and save user
body: 
{
    title,
    descriptionText,
    imageUrl,
    price,
    quantity?
}
response: 201 | 401 | 500


PUT /api/v1/listing/
requires auth token
body: 
{
    title?,
    descriptionText?,
    imageUrl?,
    price?,
    quantity?
}
response: 200 | 401 | 500