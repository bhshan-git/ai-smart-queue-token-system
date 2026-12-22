# AI Smart Queue and Token System for Ration Shops and Government Offices

A Modern Web Application project that lets citizens book a queue token from home
instead of standing in long lines at ration shops and government offices.
AI predicts the waiting time so people arrive only when their turn is near —
especially helpful for elderly citizens.

**Live demo:** https://muse.ai/s/smart-queue-demo-exn72r3xawxojy/AATx14QfeWQKC-cwgcsxoGLXKEaS3F1_CSGsKvA-TXk

## Problem
- Long queues at ration shops and government offices waste hours.
- Elderly and working people suffer the most.
- No information about how long the wait will be.

## Solution / Features
- Book a token from home through a web app (choose centre + service).
- AI-predicted waiting time and expected turn time.
- Live queue board: now-serving token and tokens ahead.
- Counter (admin) view to call the next token / mark no-show.
- Token status: waiting → near turn → now serving → served.

## Tech Stack
React · Node.js · Python (waiting-time prediction) · PostgreSQL · REST API

## Base Papers
1. Soman et al., "Mobile-Augmented Smart Queue Management System for Hospitals", IEEE CBMS 2020. DOI: 10.1109/CBMS49503.2020.00086
2. Limlawan & Anussornnitisarn, "Development of Waiting Time Predictor Based Artificial Neural Network", IOP 2020. DOI: 10.1088/1757-899X/847/1/012026
3. Loureiro et al., "Predicting Multiple Domain Queue Waiting Time via Machine Learning", Springer LNCS 2023. DOI: 10.1007/978-3-031-36805-9_27

## Run the demo locally
Open `index.html` in any browser. It is a self-contained simulation
(sample data) of the token booking and queue board.

---
Bhushan Mahavir Niprul · Third Year B.Tech, AI & DS · Yashoda Technical Campus, Satara
