---
title: Site Management
description: Manage site configuration
author: Michael Wong
---

## Overview

The Site Management section covers operational tasks for the public-facing site. The following actions are available from the [Site menu](/admin/site):

- **Search database** - search by keyword across the database;
- **View site info** - view version metadata about the current site
- **View site analytics** - if enabled, view Cloudflare Web Analytics for the website
- **Access EmDash CMS** - open the EmDash CMS editor in a new tab
- **Rebuild site** - trigger a rebuild of the public site
- **Purge cache** - invalidate cached database responses
- **Contact responses** - view and manage messages submitted through the public contact form

## Database Search
You can use database search to search by keyword across the database.

## Site Information
### Version Metadata
**View site info** allows you to access information about this version of the website code. This includes the ID of the website code build, the date/time it was built, and configuration information on the page.

### Analytics
If activated, you can view page analytics and see what pages are accessed most frequently.

## EmDash CMS
EmDash CMS is the primary content management system used to create website pages. See the EmDash CMS documentation to review instructions.

## Rebuild Site
When you make edits to the website, including changes to the database and creating new website pages, they are not published immediately, *even if you press "Publish."* To complete publication, you need to **rebuild the site.**

Rebuilding the site commands a Cloudflare Builds instance to regenerate the website and connect the new version to the Internet. Builds take approximately 75-90 seconds to complete.

Only administrators, and users with the "rebuild" permission - granted by the siteeditor, designer, and pagewriter roles - can initiate a rebuild to publish database, website page, and website design changes. If you do not have those permissions, contact someone who does.

You can check if the rebuild succeeded by using **View site info** - check the timestamp at the top.

You can only initiate a rebuild *at least 30 minutes after the last rebuild.* (Administrators are subject to a 3-minute cooldown.)

## Purge Cache
When you edit the database, we don't immediately update other references to the database in the website's memory. This may cause search results and views of database records to be outdated.

To fix this, you can **purge the cache**: this deletes our temporary copies in our memory of the database, making your results correct immediately. However, **you do not need to do this**: your work was saved, and any visual problems you see are temporary and will go away over time.

## Contact Responses
If a page carries a contact form, visitor submissions appear here. Each response shows the sender's name, subject, email/phone, message, an automated spam score, and when it was received.

You can mark responses read or unread, delete them individually or in bulk, and hide likely-spam responses with the filter checkbox. **Download CSV** exports the full list for use outside the site.

Responses are kept in a capped queue: once the queue fills, submitting a new one automatically removes the oldest response you've already read to make room. If every stored response is still unread, new submissions are temporarily rejected until you clear some out - review and delete (or leave marked read) older responses periodically so the form stays available.

Responses are deleted automatically 12 months after they arrive, read or unread. Download a CSV first if you need to keep one longer.

## Questions
Any questions? Contact [contact@michaelwongmusic.com](mailto:contact@michaelwongmusic.com).