"""
forecast.py
-----------
AI Smart Queue and Token System for Ration Shops and Government Offices

AI Crowd Forecast: predicts how crowded a centre will be at each hour
of the day (8 AM - 8 PM) and recommends the best (quietest) time to
visit. This is the ML companion to train_model.py / predict.py, which
predict the waiting time once a token is booked; this module predicts
the crowd BEFORE the citizen decides when to come.

Why synthetic data?
    We do not have real hourly crowd data from a ration shop /
    government office yet, so we generate realistic sample data from a
    typical daily crowd pattern (morning peak, lunch dip, afternoon
    peak) plus noise. These numbers are made up for the demo/project -
    they are NOT measured from any real centre. Later, this same code
    can be retrained on real token data collected by the backend
    (tokens issued per hour, per centre).

Features (input):
    hour                      -> hour of day, 8-20 (8 AM - 8 PM)
    day_of_week               -> 0 = Monday, ... 6 = Sunday
    centre_type               -> 0 = ration shop, 1 = government office,
                                 2 = other centre
    historical_queue_length   -> typical queue length seen at this centre
                                 around this hour on past days

Target (output):
    expected_queue            -> expected number of people in the queue
    crowd_level               -> "Low" / "Medium" / "High", derived from
                                 expected_queue (see crowd_level_for)

Model:
    RandomForestRegressor from scikit-learn (same choice as
    train_model.py). If the trained model file (forecast_model.pkl)
    is not available, a simple formula based on the daily crowd
    pattern is used instead, so the forecast still works - the same
    fallback idea as predict.py.

Usage:
    python forecast.py --train
    python forecast.py --centre-type ration_shop --day 0 --historical-queue 18
    python forecast.py --centre-type government_office --hour 11 --historical-queue 25

Author: Bhushan Mahavir Niprul
        Third-Year B.Tech, AI & DS
        Yashoda Technical Campus, Satara
"""

import argparse
import os
import pickle
import random
from datetime import datetime


# Hours covered by the forecast: 8 AM to 8 PM (13 hourly entries),
# matching the backend endpoint GET /api/centres/:id/forecast.
FORECAST_HOURS = list(range(8, 21))

# Centre types the model understands. The name -> number mapping must
# stay the same between training and prediction.
CENTRE_TYPES = {
    "ration_shop": 0,
    "government_office": 1,
    "other": 2,
}

# Feature order used for training AND prediction (do not reorder).
FEATURE_COLUMNS = [
    "hour",
    "day_of_week",
    "centre_type",
    "historical_queue_length",
]

# Typical queue length for each hour on an average day at an average
# centre. This daily pattern is an ASSUMPTION used to generate the
# synthetic training data (and for the formula fallback):
#   - quiet when the centre opens at 8 AM
#   - morning peak 10 AM - 12 PM (everyone comes early)
#   - lunch-time dip around 1-2 PM
#   - second peak 3-5 PM
#   - crowd falls in the evening, quietest near closing (8 PM)
HOURLY_CROWD_PROFILE = {
    8: 6,
    9: 14,
    10: 26,
    11: 32,
    12: 28,
    13: 16,
    14: 12,
    15: 20,
    16: 24,
    17: 20,
    18: 13,
    19: 8,
    20: 5,
}

# How busy each centre type usually is, compared to an average centre.
CENTRE_TYPE_MULTIPLIER = {
    0: 1.15,  # ration shops: heavy crowd, especially on distribution days
    1: 1.00,  # government offices: average
    2: 0.85,  # other centres: usually quieter
}

# Crowd level thresholds on expected_queue.
LOW_CROWD_MAX = 10     # expected_queue < 10        -> "Low"
MEDIUM_CROWD_MAX = 25  # 10 <= expected_queue < 25  -> "Medium"
                       # expected_queue >= 25       -> "High"

# Number of synthetic samples to generate for training.
NUM_SAMPLES = 5000


def centre_type_code(centre_type):
    """
    Convert a centre type name (or an already-numeric code) to the
    number used by the model. Unknown names fall back to "other".
    """
    if isinstance(centre_type, int):
        return centre_type if centre_type in CENTRE_TYPE_MULTIPLIER else 2

    name = str(centre_type or "").strip().lower().replace(" ", "_").replace("-", "_")
    if name in CENTRE_TYPES:
        return CENTRE_TYPES[name]
    if "ration" in name:
        return CENTRE_TYPES["ration_shop"]
    if "gov" in name or "office" in name:
        return CENTRE_TYPES["government_office"]
    return CENTRE_TYPES["other"]


def day_multiplier(day_of_week):
    """
    How much busier/quieter a weekday is, compared to an average day.
    Monday is the busiest (weekend backlog), Saturday is busy at
    ration shops, and Sunday is very quiet (most centres closed or
    working with a skeleton staff).
    """
    multipliers = {
        0: 1.20,  # Monday
        1: 1.05,  # Tuesday
        2: 1.00,  # Wednesday
        3: 1.00,  # Thursday
        4: 1.10,  # Friday
        5: 1.15,  # Saturday
        6: 0.35,  # Sunday
    }
    return multipliers.get(day_of_week, 1.0)


def crowd_level_for(expected_queue):
    """Turn an expected queue length into Low / Medium / High."""
    if expected_queue < LOW_CROWD_MAX:
        return "Low"
    if expected_queue < MEDIUM_CROWD_MAX:
        return "Medium"
    return "High"


def hour_label(hour):
    """8 -> '8 AM', 12 -> '12 PM', 14 -> '2 PM'."""
    suffix = "AM" if hour < 12 else "PM"
    hour_12 = hour % 12 or 12
    return f"{hour_12} {suffix}"


def window_label(hour):
    """14 -> '2:00-3:00 PM' (the one-hour visiting window)."""
    start_suffix = "AM" if hour < 12 else "PM"
    end_hour = hour + 1
    end_suffix = "AM" if end_hour < 12 else "PM"
    start_12 = hour % 12 or 12
    end_12 = end_hour % 12 or 12
    if start_suffix == end_suffix:
        return f"{start_12}:00–{end_12}:00 {end_suffix}"
    return f"{start_12}:00 {start_suffix}–{end_12}:00 {end_suffix}"


def formula_prediction(hour, day_of_week, centre_type, historical_queue_length):
    """
    Simple formula-based expected queue. Used to generate the
    synthetic training target and as fallback when the trained model
    file is not available (same idea as predict.py).

    The expected queue is a mix of:
        - what this centre usually sees at this hour
          (historical_queue_length), and
        - the typical daily crowd pattern for this hour/day/centre.
    """
    profile_queue = (
        HOURLY_CROWD_PROFILE.get(hour, 10)
        * day_multiplier(day_of_week)
        * CENTRE_TYPE_MULTIPLIER[centre_type_code(centre_type)]
    )
    historical = max(float(historical_queue_length or 0), 0)
    expected_queue = 0.55 * historical + 0.45 * profile_queue
    return max(expected_queue, 0)


def generate_synthetic_data(num_samples=NUM_SAMPLES, seed=42):
    """
    Generate a synthetic crowd-forecast dataset (list of dicts).

    HONEST NOTE: this data is invented from the assumptions above
    (HOURLY_CROWD_PROFILE, day/centre multipliers) plus random noise.
    It does not come from any real ration shop or office. It only
    demonstrates the model; real deployment needs real hourly token
    data from the backend.
    """
    rng = random.Random(seed)  # fixed seed -> same data every run
    rows = []

    for _ in range(num_samples):
        hour = rng.choice(FORECAST_HOURS)
        day_of_week = rng.randint(0, 6)
        centre_type = rng.choice(list(CENTRE_TYPES.values()))

        # Historical queue: what this centre typically saw at this
        # hour on past days, i.e. the profile value with variation.
        typical = (
            HOURLY_CROWD_PROFILE[hour]
            * day_multiplier(day_of_week)
            * CENTRE_TYPE_MULTIPLIER[centre_type]
        )
        historical_queue_length = max(
            0, round(typical * rng.uniform(0.6, 1.4) + rng.gauss(0, 2))
        )

        # Target: formula value + noise (real days are never exact).
        expected_queue = formula_prediction(
            hour, day_of_week, centre_type, historical_queue_length
        ) + rng.gauss(0, 2.5)
        expected_queue = round(max(expected_queue, 0), 2)

        rows.append({
            "hour": hour,
            "day_of_week": day_of_week,
            "centre_type": centre_type,
            "historical_queue_length": historical_queue_length,
            "expected_queue": expected_queue,
        })

    return rows


def train_model(num_samples=NUM_SAMPLES):
    """
    Train the RandomForestRegressor on synthetic data, print the
    evaluation (MAE + R2, like train_model.py), save the model to
    ml/forecast_model.pkl and return (model, metrics dict).

    scikit-learn/pandas are imported here (not at the top) so that
    the formula-fallback prediction below still works on a machine
    where the ML packages are not installed yet.
    """
    import pandas as pd
    from sklearn.ensemble import RandomForestRegressor
    from sklearn.metrics import mean_absolute_error, r2_score
    from sklearn.model_selection import train_test_split

    print("Generating synthetic crowd-forecast dataset...")
    data = pd.DataFrame(generate_synthetic_data(num_samples))
    print(f"Dataset shape: {data.shape}")
    print(data.head())
    print()

    X = data[FEATURE_COLUMNS]
    y = data["expected_queue"]

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42
    )
    print(f"Training samples: {len(X_train)}")
    print(f"Testing samples : {len(X_test)}")
    print()

    print("Training RandomForestRegressor...")
    model = RandomForestRegressor(
        n_estimators=200,   # number of decision trees in the forest
        max_depth=None,     # let trees grow fully
        random_state=42,    # for reproducible results
        n_jobs=-1,          # use all CPU cores for faster training
    )
    model.fit(X_train, y_train)

    predictions = model.predict(X_test)
    mae = mean_absolute_error(y_test, predictions)
    r2 = r2_score(y_test, predictions)

    print()
    print("----- Model Evaluation -----")
    print(f"Mean Absolute Error (MAE) : {mae:.2f} people")
    print(f"R2 Score                  : {r2:.4f}")
    print()
    print("Meaning:")
    print(f"  On average, our expected-queue prediction is wrong by about {mae:.2f} people.")
    print("  R2 close to 1.0 means the model explains the data very well.")
    print("  (Remember: this is synthetic data, so a good score only proves")
    print("   the model learned our assumed crowd pattern.)")
    print()

    print("----- Feature Importance -----")
    for feature, importance in zip(FEATURE_COLUMNS, model.feature_importances_):
        print(f"  {feature:26s} : {importance:.4f}")
    print()

    # Save next to this script, no matter where the command is run from.
    script_dir = os.path.dirname(os.path.abspath(__file__))
    model_path = os.path.join(script_dir, "forecast_model.pkl")
    with open(model_path, "wb") as file:
        pickle.dump(model, file)

    print(f"Model saved to: {model_path}")
    print("Done. Now you can run forecast.py to see an hourly forecast.")
    return model, {"mae": mae, "r2": r2, "model_path": model_path}


def load_model():
    """
    Load the trained model from forecast_model.pkl.
    Returns None if the file is not found or cannot be loaded.
    """
    script_dir = os.path.dirname(os.path.abspath(__file__))
    model_path = os.path.join(script_dir, "forecast_model.pkl")

    if not os.path.exists(model_path):
        return None

    try:
        with open(model_path, "rb") as file:
            return pickle.load(file)
    except Exception as error:
        print(f"Warning: Could not load model ({error}). Using formula instead.")
        return None


def predict_crowd(hour, day_of_week, centre_type, historical_queue_length,
                  model=None):
    """
    Predict the crowd for one hour.

    Returns a dict: {hour, label, expected_queue, crowd_level, source}
    Uses the trained model when available, else the formula fallback.
    """
    centre_code = centre_type_code(centre_type)
    historical = max(float(historical_queue_length or 0), 0)

    if model is None:
        model = load_model()

    if model is not None:
        # Features must be in the SAME order used during training.
        features = [[hour, day_of_week, centre_code, historical]]
        expected_queue = max(float(model.predict(features)[0]), 0)
        source = "ML model (RandomForestRegressor)"
    else:
        expected_queue = formula_prediction(
            hour, day_of_week, centre_code, historical
        )
        source = "Formula fallback (forecast_model.pkl not found - run forecast.py --train first)"

    expected_queue = round(expected_queue)
    return {
        "hour": hour,
        "label": hour_label(hour),
        "expected_queue": expected_queue,
        "crowd_level": crowd_level_for(expected_queue),
        "source": source,
    }


def forecast_day(day_of_week, centre_type, historical_queue_length=None,
                 model=None):
    """
    Predict the crowd for every hour 8 AM - 8 PM and find the best
    (quietest) time to visit.

    historical_queue_length is the centre's typical queue length. If
    it is not given, the typical value for each hour is taken from
    the assumed daily pattern. If it is given, it is scaled per hour
    using that pattern (peak hours get a bigger historical value
    than quiet hours).

    Returns: {"forecast": [13 hourly dicts], "best_time": {...}}
    """
    centre_code = centre_type_code(centre_type)
    if model is None:
        model = load_model()

    average_profile = sum(HOURLY_CROWD_PROFILE.values()) / len(HOURLY_CROWD_PROFILE)

    forecast = []
    for hour in FORECAST_HOURS:
        if historical_queue_length is None:
            historical = (
                HOURLY_CROWD_PROFILE[hour]
                * day_multiplier(day_of_week)
                * CENTRE_TYPE_MULTIPLIER[centre_code]
            )
        else:
            historical = historical_queue_length * (
                HOURLY_CROWD_PROFILE[hour] / average_profile
            )

        forecast.append(
            predict_crowd(hour, day_of_week, centre_code, historical, model=model)
        )

    # Best time = smallest expected queue; earliest hour wins a tie.
    best = min(forecast, key=lambda entry: (entry["expected_queue"], entry["hour"]))
    best_time = {
        "hour": best["hour"],
        "label": best["label"],
        "window_label": window_label(best["hour"]),
        "expected_queue": best["expected_queue"],
        "crowd_level": best["crowd_level"],
    }

    return {"forecast": forecast, "best_time": best_time}


def main():
    parser = argparse.ArgumentParser(
        description="Forecast hourly crowd (8 AM - 8 PM) and best time to visit."
    )
    parser.add_argument("--train", action="store_true",
                        help="Train the model on synthetic data and save forecast_model.pkl")
    parser.add_argument("--centre-type", default="ration_shop",
                        choices=list(CENTRE_TYPES.keys()),
                        help="Centre type (default: ration_shop)")
    parser.add_argument("--day", type=int, default=None,
                        help="Day of week (0=Monday ... 6=Sunday). Default: today")
    parser.add_argument("--hour", type=int, default=None,
                        help="Predict only this hour (8-20). Default: full day forecast")
    parser.add_argument("--historical-queue", type=float, default=None,
                        help="Typical/historical queue length at this centre")

    args = parser.parse_args()

    if args.train:
        train_model()
        return

    # If day is not given, use today's day (Monday=0 ... Sunday=6).
    day = args.day if args.day is not None else datetime.now().weekday()

    if args.hour is not None:
        historical = args.historical_queue
        if historical is None:
            historical = HOURLY_CROWD_PROFILE.get(args.hour, 10)
        result = predict_crowd(args.hour, day, args.centre_type, historical)
        print(f"Centre type        : {args.centre_type}")
        print(f"Hour / Day         : {result['label']} / day {day} (0=Mon)")
        print(f"Historical queue   : {historical:g} people")
        print(f"Prediction source  : {result['source']}")
        print(f"Expected queue     : {result['expected_queue']} people")
        print(f"Crowd level        : {result['crowd_level']}")
        return

    result = forecast_day(day, args.centre_type, args.historical_queue)

    print(f"Centre type        : {args.centre_type}")
    print(f"Day                : {day} (0=Mon ... 6=Sun)")
    print(f"Prediction source  : {result['forecast'][0]['source']}")
    print()
    print(f"{'Hour':<8} {'Expected queue':<16} {'Crowd level'}")
    print("-" * 40)
    for entry in result["forecast"]:
        print(f"{entry['label']:<8} {entry['expected_queue']:<16} {entry['crowd_level']}")
    print()
    best = result["best_time"]
    print(
        f"Best time to visit : {best['window_label']} "
        f"(expected queue {best['expected_queue']} people, {best['crowd_level']} crowd)"
    )


if __name__ == "__main__":
    main()
