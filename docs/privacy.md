# Privacy

[Bever](index.md) is a program that runs on your device. Its makers run no server for it, and receive nothing from it.

## What Bever keeps, and where

- **Your notes, their attachments, and the search index** are kept on your device, in the application's own data folder.
- **Sign-ins to your storages** (a pCloud access token, what stays of a sign-in to Google, the password of a WebDAV server) are kept in the credential vault of your device's operating system.

## What leaves your device, and where it goes

Nothing, unless you ask for it:

- **Synchronization**, which you start yourself, sends your notes and attachments to the storage you added, and to no one else: to pCloud, to your Google Drive, or to the WebDAV server whose address you gave. They are stored there under your own account and are subject to that service's terms and privacy policy. The copy there is not encrypted by Bever; whoever runs the storage can read it.
- **Signing in to pCloud** opens pCloud's own page in your browser. Bever receives an access token from it, and nothing else about your account but its e-mail address, which it shows in Settings.
- **Signing in to Google** opens Google's own page in your browser. Bever asks for one permission: to see and change the files and folders that Bever itself creates in your Google Drive. It cannot see, read or change anything else there. From Google it receives the tokens that this permission is used with, and the e-mail address of the account, which it shows in Settings. It uses what it receives from Google for nothing but synchronizing your library with your Drive, on your device; none of it is sent to the makers of Bever or to anyone else. You can take the permission back in your Google account, under third-party apps and services.
- **An image hosted on another website**, in a note that was clipped from the web, is requested from that website only when you click it, or when you have chosen to always load such images. That request tells the website your network address.
- **A link you open** is handed to your browser.

## What Bever does not do

- It does not collect analytics, usage data, crash reports, or advertising identifiers.
- It does not send your notes, your sign-ins, or anything about you to its makers or to any third party.
- It does not run in the background to contact a network on its own. Recognising text in images happens on your device.

## Removing your data

**Settings → Remove all data from this device** removes the notes, attachments, settings and sign-ins that Bever keeps on the device. What you synchronized stays in your storage until you remove it there.

## Changes and contact

Changes to this page are made in the project's repository, where its history can be read. Questions can be asked there: <https://github.com/balakrishnangithub/bever/issues>.
