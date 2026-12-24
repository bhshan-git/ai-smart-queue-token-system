# ML Module — Waiting Time Prediction & AI Crowd Forecast

Part of **AI Smart Queue and Token System for Ration Shops and Government Offices**
by Bhushan Mahavir Niprul, Third-Year B.Tech AI & DS, Yashoda Technical Campus, Satara.

## What this module does

When a citizen books a token, the system should tell them **approximately how
many minutes they will wait** and **when their turn will come**. Guessing this
by hand is difficult because waiting time depends on many things together:
how many people are ahead, how many counters are open, how fast each counter
works, and whether it is a peak hour or a busy day like Monday.

This module trains a Machine Learning model (Random Forest Regressor) on
queue data and uses it to predict the waiting time in minutes.

## Features and target

| Name | Type | Meaning |
|---|---|---|
| `queue_length` | input | Number of people waiting ahead |
| `counters` | input | Number of open service counters |
| `avg_service_time_min` | input | Average minutes to serve one person |
| `hour_of_day` | input | Hour when the token is taken (0–23, office hours 9–17 in training data) |
| `day_of_week` | input | 0 = Monday … 6 = Sunday |
| `waiting_time_min` | **target** | Predicted waiting time in minutes |

## Training data (synthetic, for now)

We do not yet have real data from a ration shop, so `train_model.py`
generates **5,000 synthetic samples** using a realistic formula plus noise:

```
waiting_time = (queue_length / counters) × avg_service_time_min
             × 1.10   if peak hour (10–12 or 14–16)
             × 1.08   if Monday
             + random noise
```

In future, when the backend collects real token data (token issued time,
counter, served time), the same training code can be retrained on that real
data — only the data-loading step changes.

## Model

- **Algorithm:** `RandomForestRegressor` (scikit-learn), 200 trees.
- **Why Random Forest?** It handles non-linear relationships well (e.g. peak
  hour + long queue together), works well on tabular data, needs no feature
  scaling, and gives feature-importance values we can explain in viva.
- **Evaluation:** 80/20 train–test split, reported with **MAE** (Mean Absolute
  Error, in minutes — easy to explain) and **R² score** (close to 1.0 is good).
- **Saved model:** `model.pkl` (created by `train_model.py`, loaded by
  `predict.py` using `pickle`).

## How to train

```bash
cd ml
pip install -r requirements.txt
python train_model.py
```

This prints the dataset shape, MAE, R², feature importance, and saves
`model.pkl` in the `ml/` folder.

## How to predict

```bash
cd ml
python predict.py --queue-length 12 --counters 2 --avg-service-time 4 --hour 11
# optional: add --day 2   (0=Monday ... 6=Sunday; default is today)
```

Example output:

```
Queue length       : 12 people
Open counters      : 2
Avg service time   : 4.0 minutes/person
Hour / Day         : 11:00 / day 2 (0=Mon)
Prediction source  : ML model (RandomForestRegressor)
Predicted waiting time: 26.4 minutes
```

> **Fallback:** If `model.pkl` is not present (model not trained yet),
> `predict.py` automatically uses the simple formula
> `(queue_length / counters) × avg_service_time` with peak-hour/Monday
> adjustment, so the system still gives an answer instead of crashing.

## How it connects to the backend (`predictWait`)

The backend (Node.js) needs a waiting-time estimate every time a token is
booked. The connection works like this:

1. Citizen books a token from the React frontend.
2. Backend counts people ahead in that centre/service queue, reads the number
   of open counters and the average service time from PostgreSQL.
3. Backend calls its **`predictWait`** function with
   `(queueLength, counters, avgServiceTime, hour, day)`.
4. `predictWait` first tries the ML model — by calling this Python module
   (`predict.py`, or later a small Python/Flask microservice wrapping
   `model.pkl`) — and if the model is unavailable, it uses the same formula
   fallback written in JavaScript.
5. Backend returns the token number + predicted waiting minutes + expected
   turn time to the frontend, which shows it to the citizen.

So the ML module is the "brain" for waiting-time prediction, the backend's
`predictWait` is the bridge, and the formula fallback keeps the system
working even if the model file is missing.

## AI Crowd Forecast & Best Time to Visit (`forecast.py`)

Waiting-time prediction answers *"if I book now, how long will I wait?"*
The crowd forecast answers the earlier question: **"when should I go so
the queue is smallest?"** For the selected centre it predicts the
expected crowd for every hour from **8 AM to 8 PM** and recommends the
**best time to visit** (the quietest hour). The frontend shows this as
an hourly bar chart (green = Low, amber = Medium, red = High/peak,
current hour highlighted) with a "Best time to visit" card, using the
backend endpoint `GET /api/centres/:id/forecast`.

### Features and target

| Name | Type | Meaning |
|---|---|---|
| `hour` | input | Hour of day, 8–20 (8 AM – 8 PM) |
| `day_of_week` | input | 0 = Monday … 6 = Sunday (Monday busiest, Sunday quietest) |
| `centre_type` | input | 0 = ration shop, 1 = government office, 2 = other centre |
| `historical_queue_length` | input | Typical queue length seen at this centre around this hour on past days |
| `expected_queue` | **target** | Expected number of people in the queue at that hour |
| `crowd_level` | derived | `Low` if expected queue < 10, `Medium` if 10–24, `High` if 25 or more |

### Training data (synthetic, for now)

> **Honest note:** we do not yet have real hourly crowd data from a
> ration shop or government office. `forecast.py` generates **5,000
> synthetic samples** from an assumed daily crowd pattern — quiet at
> 8 AM, morning peak 10 AM–12 PM, lunch dip around 1–2 PM, second peak
> 3–5 PM, quiet again by 8 PM — adjusted for day of week (Monday ×1.20,
> Sunday ×0.35, etc.) and centre type (ration shop ×1.15), mixed with
> the historical queue length, plus random noise. These numbers are
> assumptions for the demo/project, **not measurements from any real
> centre**. When the backend has collected real token data (tokens
> issued per hour, per centre), the same code can be retrained on that
> real data — only the data-loading step changes.

### Model

- **Algorithm:** `RandomForestRegressor` (scikit-learn), 200 trees — the
  same choice as the waiting-time model, for the same reasons.
- **Evaluation:** 80/20 train–test split, **MAE** (in people) and **R²
  score**, plus feature importance. On synthetic data a good score only
  proves the model learned our assumed crowd pattern.
- **Saved model:** `forecast_model.pkl` (created by
  `python forecast.py --train`, loaded by the predict functions).
- **Fallback:** if `forecast_model.pkl` is not present, prediction uses
  the formula `0.55 × historical_queue + 0.45 × typical pattern for
  that hour/day/centre`, so the forecast still works — same fallback
  idea as `predict.py`.

### How to train and predict

```bash
cd ml
pip install -r requirements.txt
python forecast.py --train        # trains + saves forecast_model.pkl

# Full-day forecast (8 AM - 8 PM) + best time to visit:
python forecast.py --centre-type ration_shop --day 0 --historical-queue 18
# --day is optional (default: today); --historical-queue is optional too

# Single hour:
python forecast.py --centre-type government_office --hour 11 --historical-queue 25
```

Example output (formula fallback, before training):

```
Centre type        : ration_shop
Day                : 0 (0=Mon ... 6=Sun)
Prediction source  : Formula fallback (forecast_model.pkl not found - run forecast.py --train first)

Hour     Expected queue   Crowd level
----------------------------------------
8 AM     7                Low
9 AM     17               Medium
10 AM    31               High
...
8 PM     6                Low

Best time to visit : 8:00–9:00 PM (expected queue 6 people, Low crowd)
```

In Python code, `predict_crowd(hour, day_of_week, centre_type,
historical_queue_length)` predicts one hour and
`forecast_day(day_of_week, centre_type, historical_queue_length)`
returns all 13 hourly entries plus the `best_time` recommendation —
the same shape the backend forecast endpoint serves to the frontend.

## Files

| File | Purpose |
|---|---|
| `train_model.py` | Generate synthetic data, train + evaluate model, save `model.pkl` |
| `predict.py` | CLI to predict waiting time for given queue conditions |
| `forecast.py` | AI crowd forecast: train (`--train`), hourly 8 AM–8 PM forecast + best time to visit, formula fallback |
| `requirements.txt` | Python packages needed (`scikit-learn`, `pandas`, `numpy`) |
| `model.pkl` | Trained waiting-time model (generated by `train_model.py`, not written by hand) |
| `forecast_model.pkl` | Trained crowd-forecast model (generated by `forecast.py --train`, not written by hand) |
