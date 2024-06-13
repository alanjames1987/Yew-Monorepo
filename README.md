<h1 align="center">

  [Yew](https://github.com/alanjames1987/Yew-Monorepo)

</h1>

## About

This is the Yew Monorepo. It holes all the different components of the Yew application.

## Components

### API

The API is the main entry point for the Yew application. It is a Node.js application that uses the NestJS framework to handle HTTP requests and responses.

This is the data layer that most users will interact with.

### CRON

The CRON project runs a set of code on a schedule. It is used to query the API and create RabbitMQ tasks that will run on a queue by the ETL system.

### ETL

The ETL project is the main project that pulls data and gives it back to the APIs. This is where all the integrations are run.

### APP

The APP project is a mobile, web, and desktop application that uses the API to pull data and display it in a user friendly way.

### WWW

The WWW project is the main website for the company. It is primarily used for marketing and to showcase the company's products and services.

### DOCS

The DOCS project is the documentation for the Yew Monorepo. It is used to explain how to use the different components of the Monorepo and how they work together.

### Data Flow

Understanding how the data flows between the different components of the Yew Monorepo is important for understanding how the application works and how to make changes to it.

All the data starts in either the APP or API, depending on your perspective.

The user signs up for Yew through the APP. Their data is send to the API for storage.

Once the user logs in they are prompted to connect their account to a different service. Some services are connected by logging in to them, like Google Calendar or Gmail. Other services are connected through configuration, like the RSync and SFTP service, which can read documents from a remote server and store them within the API database.

Once these services are connected the system has to be promoted to start downloading the linked data.

Every 15 minutes the CRON system will query the API for any new data that needs to be downloaded.

The CRON system will stream over all the data and add it to a RabbitMQ queue. It's important that we only have one system looping over the data, otherwise we could end up with duplicate data. Multiple CRONs can also cause slowdown if they are all streaming data from the APIs at the same time.

The ETL system will pull the data from the RabbitMQ queue and run the corresponding integrations. The integrations will then send the data back to the API for storage.

At this point the data is stored in the API database and can be queried by the APP.

# Story

You struggle with completing task that come so easy to everyone else. You struggle to drink enough water and often forget to eat. Household chores tend to pile up around you and you struggle to break down the task in to manageable steps.

It makes you feel overwhelmed and triggers episodes of depression and anxiety.

If only you had a buddy or friend to complete all these task with.

You think this as you are carving a cute animal figure into a piece of yew wood.

As soon as you finish carving your cute little yew wood creature it comes to life. Now it's your responsibility to help Yew survive by completing the your everyday task together, helping each other along the way.