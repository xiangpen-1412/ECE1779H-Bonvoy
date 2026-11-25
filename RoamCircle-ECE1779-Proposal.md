# RoamCircle: A Cloud-Deployed Travel Application

**Course:** ECE1779 — Introduction to Cloud Computing  
**Team:** Xiangpeng Ji, Jett Lu  
**Application framework:** Next.js  
**Cloud platform:** Kubernetes on DigitalOcean  
**Submission date:** November 7, 2026

## 1. Motivation

RoamCircle is a travel-focused web application where users share experiences, interact with others, and discover destinations. Its intended users are students and independent travelers who consider personal preferences and friends' experiences when planning travel.

The application maintains accounts, posts, images, ratings, and conversations. These records should remain available after application updates or container replacement. The development team also needs a repeatable deployment process, visibility into resource usage, and a way to recover stored data.

This project focuses on operating the travel application in a cloud environment. We will investigate containerization, orchestration, persistence, monitoring, automated deployment, and recovery through representative application workflows.

## 2. Objectives, Architecture, and Key Features

### Objectives and Application Scope

Travel workflows such as login, publishing and viewing posts, messaging, and destination discovery will provide realistic scenarios for evaluating the cloud system. Recommendation methods remain undecided and will not be specified in detail in this proposal.

The main objectives are to:

- Establish a reproducible local environment using containers.
- Deploy and manage the application using Kubernetes on DigitalOcean.
- Support application replication and preserve stored data across restarts.
- Observe resource usage and configure basic alerts.
- Demonstrate automated deployment and database backup/recovery.

For a two-person team, the first version will emphasize working cloud capabilities and straightforward application workflows. Extensive UI refinement, a large microservices architecture, and custom machine-learning models are outside scope.

### System Architecture

**Application and local environment.** Next.js will provide the application's frontend and backend. Docker will package the application, while Docker Compose will run the application and PostgreSQL together locally. We will use minikube to check Kubernetes configuration before deploying to the cloud. Frontend styling and detailed application implementation are not the focus of this proposal.

**Cloud deployment and orchestration.** We will deploy to DigitalOcean Kubernetes (DOKS). Kubernetes Deployments and Services will manage application instances and provide access to them. We will demonstrate multiple application replicas and verify behavior when an instance is replaced or updated. Specific networking and deployment settings will be finalized during implementation.

The application will remain a single full-stack project. Existing application logic will be preserved where practical, with adjustments where cloud configuration or replication requires them. We will check that authentication, content access, and communication work across application instances rather than depending entirely on one process's memory.

**Database and persistent storage.** PostgreSQL will store application records, including users, posts, destination ratings, and conversations. Related records will be connected through database relationships, and the backend will handle database access.

PostgreSQL's data files will be stored on persistent storage rather than only inside a replaceable container. In Kubernetes, a PersistentVolumeClaim (PVC) requests the storage that the database uses. We plan to use DigitalOcean persistent volumes and verify that saved records remain after the database Pod is replaced. PostgreSQL remains the database; the volume provides storage for its files. Detailed storage configuration will be decided during implementation. [DigitalOcean storage guidance](https://docs.digitalocean.com/products/kubernetes/how-to/add-volumes/)

**Images and application data flow.** DigitalOcean Spaces is the planned storage service for uploaded images, with file references associated with posts in PostgreSQL. A user submits a post through the web interface; the backend verifies access, saves the records and images, and makes the post available to subsequent requests. Shared storage allows different application instances to access the same content.

**Access control.** Password login and JWT access tokens will authenticate protected requests. RBAC and ownership or membership checks will restrict access to application content. Credentials will be supplied through deployment configuration rather than committed to source control.

**Monitoring.** We will use DigitalOcean's existing dashboards and metrics to observe resource usage, including CPU, memory, and relevant disk metrics. Basic alerts will notify the team when selected thresholds are exceeded. Application logs and Kubernetes status information will support troubleshooting. Monitoring will use provider tools rather than a separately developed administration interface; precise thresholds will be selected after observing normal usage. [Provider monitoring guidance](https://docs.digitalocean.com/products/kubernetes/how-to/monitoring/)

This architecture separates application execution from persistent data while keeping the deployment manageable. DOKS reduces control-plane administration, although Kubernetes configuration and cloud resource costs still require planning. We will use a small deployment appropriate to the demonstration workload.

### Advanced Features

**1. CI/CD Pipeline**

We plan to use GitHub Actions to run checks, build and publish the application container image, and deploy changes to Kubernetes. The workflow will verify that the updated application is available. The demonstration will show a change progressing through the pipeline to the deployed system. Detailed workflow configuration will be finalized during development.

**2. Backup and Recovery**

We will automate PostgreSQL backups and store them separately from the live database, using cloud object storage. We will test restoration into a separate database and verify representative records. This demonstrates recovery from a backup, independently of preserving data when a container restarts. Backup scheduling and retention settings will be chosen during implementation.

The application domain also appears in our ECE1724 project. The Cloud project will use a separate repository and document its own architecture, infrastructure, development work, and evaluation. Shared material will be identified, and the intended overlap will be checked against the course's cross-project expectations. We do not assume that copying and deploying another course's submission is sufficient. [Cross-course guidance](https://www.eecg.utoronto.ca/~cying/courses/ece1779-cloud/project/common-questions/)

## 3. Project Plan and Team Responsibilities

### Team Responsibilities

| Member | Main responsibility | Planned work |
| --- | --- | --- |
| Xiangpeng Ji | Containerization and Cloud Deployment | Docker and Docker Compose setup; local Kubernetes validation; DigitalOcean deployment; application replication and service access; CI/CD pipeline. |
| Jett Lu | Data Persistence and Operations | PostgreSQL integration; persistent storage; image-storage integration; provider monitoring and alerts; database backup and recovery. |

Both members will handle application integration, deployment troubleshooting, testing, documentation, and the final demonstration. Jett Lu will lead database persistence work, with Xiangpeng Ji helping connect it to Kubernetes. We will agree on configuration and data-access requirements early and use GitHub issues, regular commits, and reviewed changes to coordinate work.

### Development Plan

| Period in 2026 | Planned outcome |
| --- | --- |
| November 6–7 | Finalize scope and responsibilities; submit the proposal by November 7, 11:59 PM. |
| November 8–14 | Establish Docker/Compose, PostgreSQL storage, local Kubernetes configuration, and an initial DigitalOcean deployment. |
| November 15–20 | Integrate the main workflows, application replicas, image storage, and monitoring. Develop deployment automation and backup procedures. |
| November 21–24 | Validate core requirements and rehearse the demonstration; target both advanced features for completion. Submit the introduction by November 23 and slides by November 24. |
| November 25–December 2 | Present the November 24 snapshot on the assigned date; continue fixes, testing, and documentation separately. |
| December 3–5 | Verify the deployed system and clean setup instructions; complete the report, AI interaction record, and demo video; submit by December 5, 11:59 PM. |

### Validation and Feasibility

Validation will cover application workflows, requests reaching multiple replicas, instance replacement, data persistence, monitoring alerts, automated deployment, and backup restoration. Test accounts and sample content will make demonstrations repeatable. Logs, screenshots, and observed results will support the final report.

A working container image is needed before deployment, persistent storage before restart testing, and a working release process before deployment automation. Main risks include Kubernetes configuration errors, application behavior across replicas, resource limits, and integration delays. Early cloud deployment and simple feature versions will leave time to resolve these issues. We will report observed interruptions and limitations rather than promise uninterrupted availability.

All core capabilities must be demo-ready by November 24. If cloud deployment is incomplete then, we will demonstrate the working local setup and explain its mapping to DOKS. The final submission will include the functioning DigitalOcean deployment and live URL.

## 4. Initial Team Reasoning and AI-Assisted Exploration

### 4.1 Initial Team Reasoning

Our initial idea was a travel-sharing application with user accounts, destination-specific posts, photos, ratings, and conversations. These workflows would provide practical examples of a stateful application to deploy and operate in the cloud. Our early technical direction was to use Next.js, PostgreSQL, and separate storage for uploaded images.

Our initial deployment preference drew on one team member's prior AWS experience and familiarity with Docker, Docker Compose, and Kubernetes. Given the course's choice of DigitalOcean or Fly.io, we leaned toward DigitalOcean because its infrastructure-oriented approach felt closer to the deployment workflow he was used to. We preferred Kubernetes over Docker Swarm because of that familiarity and a stronger interest in exploring Kubernetes further. This led to our planned use of DigitalOcean Kubernetes (DOKS), a managed Kubernetes service.

For ECE1779, we wanted to focus our effort on containerization, deployment, replication, persistence, monitoring, and recovery. We therefore planned to use established frameworks and services and keep the application workflows manageable for two people. Extensive frontend refinement and a custom recommendation algorithm were not initial priorities. Questions to resolve included how to organize the application data, keep conversations private across application instances, preserve records after container replacement, and divide and integrate the work between two developers.

### 4.2 Exploration and Evaluation

We used ChatGPT to review the course requirements, compare possible technical approaches, and identify gaps in our initial project plan. This helped us narrow the scope of RoamCircle and clarify the responsibilities of our two-person team.

One example involved examining how PostgreSQL persistence and application deployment should be handled. AI-assisted exploration helped identify the distinction between persistent database storage and replaceable application containers. We considered this alongside the course requirements and cloud provider documentation when refining the proposed architecture.

We also revised the initial plan to focus on realistic features and avoid committing to technical details that had not yet been tested. The team remains responsible for the final architecture, implementation decisions, and verification of the system.