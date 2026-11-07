### Listing Service Plan
GET     /api/v1/listing             -- gets a list of listings (later with filteration and etc)
GET     /api/v1/listing/:id         -- gets a listing with ID
POST    /api/v1/listing             -- create a new listing
PUT     /api/v1/listing/:id         -- edit a current listing
DELETE  /api/v1/listing/:id         -- delete a listing


POST /api/v1/listing/
requires auth token and save user
body: 
{
    title,
    descriptionText,
    imageUrl,
    price,
    quantity?,
    tags?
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
    quantity?,
    tags?
}
response: 200 | 401 | 500