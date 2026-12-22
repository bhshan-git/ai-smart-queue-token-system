# Viva Questions and Answers

**Project:** AI Smart Queue and Token System for Ration Shops and Government Offices
**Student:** Bhushan Mahavir Niprul — Third-Year B.Tech AI & DS, Yashoda Technical Campus, Satara

> Read these in simple English. In viva, answer in your own words — do not
> memorise word-to-word. If you don't know something, say it honestly.

---

### 1. What problem does your project solve?
People stand in long queues for hours at ration shops and government offices, without knowing when their turn will come. Elderly and working people suffer the most. My project lets citizens book a token from home and tells them the predicted waiting time, so they come only when their turn is near.

### 2. Why did you choose this topic?
Because it is a real daily-life problem in our area. Ration shop queues are very common, and this topic combines web development with AI, which is my branch (AI & DS).

### 3. Why is AI needed in this project? Can't we just use a formula?
A simple formula gives only a rough guess. Waiting time also depends on peak hours, busy days like Monday, and counter speed together. ML learns these patterns from data, so prediction becomes more accurate. We still keep the formula as a fallback if the model is not available.

### 4. How does waiting-time prediction work?
We give the model five inputs: queue length, number of counters, average service time, hour of day, and day of week. The trained Random Forest model outputs the waiting time in minutes. The backend then shows expected turn time = current time + predicted waiting time.

### 5. Which ML algorithm did you use and why?
Random Forest Regressor from scikit-learn. It works well on tabular data, handles non-linear patterns, does not need feature scaling, and works with a smaller dataset compared to a neural network.

### 6. What is regression? Why not classification?
Regression predicts a continuous number, like waiting time = 24.5 minutes. Classification predicts a category, like "long" or "short". We need exact minutes, so regression is correct.

### 7. From where did you get the training data?
We do not have real ration-shop data yet, so we generated synthetic data using a realistic formula: waiting time = (queue length ÷ counters) × average service time, with peak-hour and Monday effects plus random noise. In future, the model can be retrained on real token data from the backend.

### 8. How do you check if your model is good?
We split data 80% for training and 20% for testing. Then we calculate MAE (Mean Absolute Error) — on average how many minutes our prediction is wrong — and R² score, which should be close to 1. Lower MAE and higher R² means a better model.

### 9. What is your tech stack?
Frontend: React. Backend: Node.js with Express. Database: PostgreSQL. ML module: Python with scikit-learn. Frontend and backend communicate through REST APIs.

### 10. Why React for frontend?
React makes fast, component-based user interfaces. The queue board updates frequently, and React re-renders only the changed part, so the page feels live without full reload.

### 11. Why Node.js for backend?
Node.js uses JavaScript, same language as frontend, so development is faster. It is good for handling many simultaneous requests, like many citizens checking queue status at the same time.

### 12. Why PostgreSQL? Why not MongoDB?
Our data is structured and related — users, centres, services, tokens. PostgreSQL is a relational database, so joins, foreign keys and data consistency are easy. Token numbers must never duplicate, and SQL transactions help in that.

### 13. What is a REST API? Give examples from your project.
REST API is a way for frontend and backend to communicate using HTTP methods. Examples: `POST /api/tokens` to book a token, `GET /api/queue/:centreId` to see live queue, `PATCH /api/tokens/:id/next` for staff to call the next token.

### 14. What is JWT and why did you use it?
JWT means JSON Web Token. After login, the server gives the user a signed token. The frontend sends this token with every request, so the server knows who the user is without storing session data. It is used to protect booking and admin routes.

### 15. What are the main database tables?
Users, Centres, Services, Counters, and Tokens. The Tokens table stores token number, user, centre, service, status (waiting/serving/served), booked time, and predicted waiting time.

### 16. How is a token generated?
When a citizen selects a centre and service, the backend counts today's tokens for that centre and gives the next number, for example A-25. It also calculates people ahead and predicted waiting time, then saves the token with status "waiting".

### 17. What are the token statuses in your system?
Waiting → near turn (few people ahead) → now serving → served. If the person does not come, staff marks it as no-show and the queue moves ahead.

### 18. Who are the users of your system?
Two types: citizens, who book tokens and track queue status; and counter staff/admin, who call the next token, mark served or no-show, and manage counters.

### 19. How does the backend connect with the ML model?
The backend has a `predictWait` function. It takes queue length, counters, average service time, hour and day, gets prediction from the Python ML model (`model.pkl`), and if the model is unavailable it uses the formula fallback so booking never stops.

### 20. What is your first base paper about?
Soman et al. (IEEE CBMS 2020) made a mobile-augmented smart queue system for hospitals so patients don't wait in a physical crowd. We took the idea of booking from home and live queue status, and applied it to ration shops and government offices.

### 21. What is your second base paper about?
Limlawan and Anussornnitisarn (IOP 2020) developed a waiting-time predictor using an Artificial Neural Network. It showed that ML can predict queue waiting time. We used Random Forest instead because it needs less data and is easier to explain.

### 22. What is your third base paper about?
Loureiro et al. (Springer LNCS 2023) predicted queue waiting time using Machine Learning across multiple domains. It supports our idea that the same prediction approach works for different services like ration shops and offices.

### 23. What are the limitations of your project?
The model is trained on synthetic data, so accuracy on real data is not yet proven. Prediction is approximate, not exact. Citizens need a smartphone and internet. Also, if many people book and don't come (no-show), prediction can shift.

### 24. What is the future scope?
Train on real data, send SMS/WhatsApp alerts when turn is near, add Marathi/Hindi language, QR-code token, priority queue for elderly citizens, and a mobile app version.

### 25. How is your project different from a normal token system?
A normal token system only gives a number; you still don't know how long to wait. Our system also predicts waiting time using AI and shows live queue status, so citizens can plan when to leave home. That prediction + live tracking is the main difference.
