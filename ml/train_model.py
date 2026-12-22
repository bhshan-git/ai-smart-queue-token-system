"""
train_model.py
--------------
AI Smart Queue and Token System for Ration Shops and Government Offices

This script trains a Machine Learning model that predicts how many minutes
a citizen will have to wait in a queue.

Why synthetic data?
    We do not have real data from a ration shop / government office yet,
    so we generate realistic sample data using a simple formula + noise.
    Later, this same code can be retrained on real token data collected
    by the backend (token issued time, served time, etc.).

Features (input):
    queue_length          -> number of people waiting ahead
    counters              -> number of open service counters
    avg_service_time_min  -> average time to serve one person (minutes)
    hour_of_day           -> hour when token is taken (0-23)
    day_of_week           -> 0 = Monday, ... 6 = Sunday

Target (output):
    waiting_time_min      -> predicted waiting time in minutes

Model:
    RandomForestRegressor from scikit-learn.
    It works well for this type of tabular data and does not need
    feature scaling.

Author: Bhushan Mahavir Niprul
        Third-Year B.Tech, AI & DS
        Yashoda Technical Campus, Satara
"""

import os
import pickle

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestRegressor
from sklearn.metrics import mean_absolute_error, r2_score
from sklearn.model_selection import train_test_split


# Fix the random seed so results are same every time we run the script.
np.random.seed(42)

# Number of synthetic samples to generate.
NUM_SAMPLES = 5000


def generate_synthetic_data(num_samples=NUM_SAMPLES):
    """
    Generate a synthetic queue dataset.

    Basic idea of waiting time:
        waiting_time = (queue_length / counters) * avg_service_time

    Example:
        12 people ahead, 2 counters, 4 minutes per person
        -> (12 / 2) * 4 = 24 minutes

    On top of this basic formula we add:
        1. Peak-hour effect  : morning (10-12) and afternoon (14-16) are
                               busier, so waiting time increases a little.
        2. Weekend / Monday effect : Monday is usually crowded.
        3. Random noise      : real life is not perfect - sometimes a
                               counter is slow, a document is missing, etc.
    """

    # --- Generate random feature values in realistic ranges ---
    queue_length = np.random.randint(0, 61, size=num_samples)          # 0 to 60 people
    counters = np.random.randint(1, 6, size=num_samples)               # 1 to 5 counters
    avg_service_time_min = np.random.uniform(2, 10, size=num_samples)  # 2 to 10 minutes
    hour_of_day = np.random.randint(9, 18, size=num_samples)           # office hours 9 AM - 5 PM
    day_of_week = np.random.randint(0, 7, size=num_samples)            # 0=Mon ... 6=Sun

    # --- Basic waiting time formula ---
    waiting_time = (queue_length / counters) * avg_service_time_min

    # --- Peak-hour effect ---
    # If hour is between 10-12 or 14-16, add 10% extra waiting time.
    peak_hour = ((hour_of_day >= 10) & (hour_of_day <= 12)) | \
                ((hour_of_day >= 14) & (hour_of_day <= 16))
    waiting_time = np.where(peak_hour, waiting_time * 1.10, waiting_time)

    # --- Monday effect ---
    # Monday (day 0) is the first working day, so crowd is more.
    waiting_time = np.where(day_of_week == 0, waiting_time * 1.08, waiting_time)

    # --- Random noise ---
    # Add small random variation (+/-) to make data realistic.
    # Noise is proportional: bigger queues have bigger variation.
    noise = np.random.normal(loc=0, scale=2.0, size=num_samples)
    waiting_time = waiting_time + noise

    # Waiting time can never be negative, so clip it at 0.
    waiting_time = np.clip(waiting_time, 0, None)

    # --- Put everything into a pandas DataFrame ---
    data = pd.DataFrame({
        "queue_length": queue_length,
        "counters": counters,
        "avg_service_time_min": np.round(avg_service_time_min, 2),
        "hour_of_day": hour_of_day,
        "day_of_week": day_of_week,
        "waiting_time_min": np.round(waiting_time, 2),
    })

    return data


def main():
    # Step 1: Generate dataset
    print("Generating synthetic queue dataset...")
    data = generate_synthetic_data()
    print(f"Dataset shape: {data.shape}")
    print(data.head())
    print()

    # Step 2: Separate features (X) and target (y)
    feature_columns = [
        "queue_length",
        "counters",
        "avg_service_time_min",
        "hour_of_day",
        "day_of_week",
    ]
    X = data[feature_columns]
    y = data["waiting_time_min"]

    # Step 3: Split into training (80%) and testing (20%) data
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42
    )
    print(f"Training samples: {len(X_train)}")
    print(f"Testing samples : {len(X_test)}")
    print()

    # Step 4: Train the Random Forest model
    print("Training RandomForestRegressor...")
    model = RandomForestRegressor(
        n_estimators=200,   # number of decision trees in the forest
        max_depth=None,     # let trees grow fully
        random_state=42,    # for reproducible results
        n_jobs=-1,          # use all CPU cores for faster training
    )
    model.fit(X_train, y_train)

    # Step 5: Evaluate the model on test data
    predictions = model.predict(X_test)

    mae = mean_absolute_error(y_test, predictions)
    r2 = r2_score(y_test, predictions)

    print()
    print("----- Model Evaluation -----")
    print(f"Mean Absolute Error (MAE) : {mae:.2f} minutes")
    print(f"R2 Score                  : {r2:.4f}")
    print()
    print("Meaning:")
    print(f"  On average, our prediction is wrong by about {mae:.2f} minutes.")
    print(f"  R2 close to 1.0 means the model explains the data very well.")
    print()

    # Optional: show which feature is most important
    print("----- Feature Importance -----")
    for feature, importance in zip(feature_columns, model.feature_importances_):
        print(f"  {feature:22s} : {importance:.4f}")
    print()

    # Step 6: Save the trained model to ml/model.pkl
    # __file__ is this script's path, so model is saved next to this script
    # no matter from which folder we run the command.
    script_dir = os.path.dirname(os.path.abspath(__file__))
    model_path = os.path.join(script_dir, "model.pkl")

    with open(model_path, "wb") as file:
        pickle.dump(model, file)

    print(f"Model saved to: {model_path}")
    print("Done. Now you can run predict.py to predict waiting time.")


if __name__ == "__main__":
    main()
