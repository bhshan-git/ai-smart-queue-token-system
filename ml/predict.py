"""
predict.py
----------
AI Smart Queue and Token System for Ration Shops and Government Offices

Predicts waiting time (in minutes) for a queue using the trained
Random Forest model (model.pkl).

Usage:
    python predict.py --queue-length 12 --counters 2 --avg-service-time 4 --hour 11
    python predict.py --queue-length 12 --counters 2 --avg-service-time 4 --hour 11 --day 2

Arguments:
    --queue-length      Number of people waiting ahead      (required)
    --counters          Number of open counters             (required)
    --avg-service-time  Avg. minutes to serve one person    (required)
    --hour              Hour of day, 0-23                   (required)
    --day               Day of week, 0=Mon ... 6=Sun        (optional, default: today)

If model.pkl is not found (model not trained yet), this script falls
back to a simple formula so the system still gives an answer:

    waiting_time = (queue_length / counters) * avg_service_time

Author: Bhushan Mahavir Niprul
        Third-Year B.Tech, AI & DS
        Yashoda Technical Campus, Satara
"""

import argparse
import os
import pickle
from datetime import datetime


def formula_prediction(queue_length, counters, avg_service_time, hour, day):
    """
    Simple formula-based prediction.
    Used as fallback when the ML model file is not available.
    This is the same basic logic used to generate training data.
    """
    # Avoid division by zero
    if counters <= 0:
        counters = 1

    waiting_time = (queue_length / counters) * avg_service_time

    # Peak hours: 10 AM - 12 PM and 2 PM - 4 PM
    if (10 <= hour <= 12) or (14 <= hour <= 16):
        waiting_time = waiting_time * 1.10

    # Monday crowd effect
    if day == 0:
        waiting_time = waiting_time * 1.08

    return max(waiting_time, 0)


def model_prediction(queue_length, counters, avg_service_time, hour, day):
    """
    Load the trained model from model.pkl and predict waiting time.
    Returns None if model file is not found or cannot be loaded.
    """
    script_dir = os.path.dirname(os.path.abspath(__file__))
    model_path = os.path.join(script_dir, "model.pkl")

    if not os.path.exists(model_path):
        return None

    try:
        with open(model_path, "rb") as file:
            model = pickle.load(file)

        # Features must be in the SAME order used during training:
        # [queue_length, counters, avg_service_time_min, hour_of_day, day_of_week]
        features = [[queue_length, counters, avg_service_time, hour, day]]
        prediction = model.predict(features)[0]
        return max(float(prediction), 0)

    except Exception as error:
        print(f"Warning: Could not load model ({error}). Using formula instead.")
        return None


def main():
    # --- Parse command-line arguments ---
    parser = argparse.ArgumentParser(
        description="Predict queue waiting time in minutes."
    )
    parser.add_argument("--queue-length", type=int, required=True,
                        help="Number of people waiting ahead")
    parser.add_argument("--counters", type=int, required=True,
                        help="Number of open service counters")
    parser.add_argument("--avg-service-time", type=float, required=True,
                        help="Average service time per person in minutes")
    parser.add_argument("--hour", type=int, required=True,
                        help="Hour of day (0-23)")
    parser.add_argument("--day", type=int, default=None,
                        help="Day of week (0=Monday ... 6=Sunday). Default: today")

    args = parser.parse_args()

    # If day is not given, use today's day.
    # Python's weekday(): Monday=0 ... Sunday=6, same as our training data.
    day = args.day if args.day is not None else datetime.now().weekday()

    # --- Try ML model first, else use formula ---
    prediction = model_prediction(
        queue_length=args.queue_length,
        counters=args.counters,
        avg_service_time=args.avg_service_time,
        hour=args.hour,
        day=day,
    )

    if prediction is not None:
        source = "ML model (RandomForestRegressor)"
    else:
        prediction = formula_prediction(
            queue_length=args.queue_length,
            counters=args.counters,
            avg_service_time=args.avg_service_time,
            hour=args.hour,
            day=day,
        )
        source = "Formula fallback (model.pkl not found - run train_model.py first)"

    # --- Print result ---
    print(f"Queue length       : {args.queue_length} people")
    print(f"Open counters      : {args.counters}")
    print(f"Avg service time   : {args.avg_service_time} minutes/person")
    print(f"Hour / Day         : {args.hour}:00 / day {day} (0=Mon)")
    print(f"Prediction source  : {source}")
    print(f"Predicted waiting time: {prediction:.1f} minutes")


if __name__ == "__main__":
    main()
