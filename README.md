# veracode-gitlab-backend

## Local Set Up

Add the following to your `.env.local` file: 

```properties 
# Principal overrides for local development only. You can generate new principal overrides
# using the script in our node-principal repo - see README.md in that repo for more info.
PRINCIPAL_OVERRIDE=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ7XCJ1c2VySWRcIjoyLFwicGVybWlzc2lvbnNcIjpbXCJzcmNjbHJNYW5hZ2VBZ2VudHNcIixcInJlcG9TY2FuRGlzY292ZXJ5XCJdLFwiZmVhdHVyZXNcIjpbXCJFTkFCTEVfUkVQT19TQ0FOTklOR1wiLFwiWFBBX0VOQUJMRURcIl0sXCJvcmdhbml6YXRpb25JZFwiOjEsXCJvcmdhbml6YXRpb25OYW1lXCI6XCJUdXhlZG8gU2hyaW1wc1wifSIsImlhdCI6MTcxOTMyMTMwM30.cO7gUVDKrjiiZ1TUk26LWD1XLogHVK2IaaVNuXgKM2U:1
PRINCIPAL_SECRET_OR_PUBLIC_KEY=secret

# MongoDB url (mongoose does not always like to connect using "localhost" so use "127.0.0.1")
MONGO_DB_URL=mongodb://127.0.0.1:27017
# example for secured DB Test
# MONGO_DB_URL=mongodb://<user>:<pw>@127.0.0.1:27017?authMechanism=DEFAULT&authSource=admin
MONGO_DB_NAME=gitlabIntegration
```
