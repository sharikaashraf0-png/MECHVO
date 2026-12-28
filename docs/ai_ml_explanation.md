# AI and Machine Learning Explanation

## Overall status: Not Implemented

The Stitch exports include AI-themed screen designs and the React route list contains placeholder entries. The project currently has **no collected training dataset, trained model, model file, inference code, or AI API**. All four capabilities below are planned ideas. A design that displays a prediction card is not evidence that a prediction model works.

There is now a formula-based Customer Rental Price Estimator and a keyword-rule Customer Support Chat page. These are frontend demonstrations, not AI/ML: the estimator multiplies a sample daily rate by rental days and adds delivery; Support Chat selects sample text replies based on words in the question. Neither uses a trained model or AI service. The Customer chat design reference is the mobile-only `mechvo_customer_ai_chatbot_mobile` export; a separate Customer desktop chatbot export was not found.

## 1. Rental price prediction — Not Implemented

**Goal:** estimate a reasonable rental price for a machine and rental period.

**Current frontend feature:** `/customer/ai-pricing` now has a basic estimator. It calculates `sample daily price x rental days + entered delivery charge` using `equipmentData.js`. This is ordinary arithmetic, not AI/ML, and it does not use historical prices, demand, telemetry, or a trained model. The AI rental price prediction model remains **Not Implemented**.

**Possible input data:** equipment category and model, age, condition, rental duration, location, season, demand, and historical prices. These fields must be collected lawfully and checked for quality before training.

**Possible approach:** start with a simple baseline (such as the average price for a category), then compare a regression model such as Random Forest or Gradient Boosting. These are candidate methods, not a selected or tested MECHVO model.

**Evaluation:** compare predicted prices with held-out historical prices using measures such as MAE (average absolute error). Report the currency, time period, dataset size, and known limits. A model gives an estimate, not a guaranteed market price.

## 2. Predictive maintenance — Not Implemented

**Goal:** estimate whether a machine may need service soon, so staff can inspect it before a failure.

**Possible data:** service logs, operating hours, fault codes, sensor readings, machine type, and dates. The current application has no sensor connection or history dataset.

**Possible approach:** begin with rule-based service intervals as a baseline. If enough labeled historical examples exist, evaluate a classification model for failure risk or a time-to-service estimate. False alarms and missed failures have different costs, so evaluation should measure both.

## 3. Equipment image recognition — Not Implemented

**Goal:** help identify a machine or broad equipment category from a photo.

**Possible approach:** collect labeled, consented equipment images and split them into training, validation, and test sets. A computer-vision classifier could be fine-tuned from a suitable pretrained model. It should show confidence and allow a person to correct mistakes.

The project currently has no image dataset, upload feature, image model, or inference endpoint. Do not claim that it recognizes equipment.

## 4. Rental demand prediction — Not Implemented

**Goal:** estimate how much equipment of a category may be requested in a future period or location.

**Possible data:** dated booking history, cancellations, category, region, and relevant calendar/season information. Historical bookings may not represent future demand, so data limitations must be documented.

**Possible approach:** first compare with a simple seasonal-naive forecast, then try a time-series model if there is enough reliable history. Measure error on later dates that were held out from training. The Stitch mobile design shows an AI demand concept, not a functioning forecast.

## Responsible implementation checklist (future)

1. Define the business question and the unit being predicted.
2. Collect appropriate, permissioned data and document missing or biased data.
3. Create a simple baseline before a complex model.
4. Separate training and evaluation data correctly.
5. Report metrics and limitations honestly.
6. Show predictions as decision support with human review.
7. Monitor results after release and retrain only with a controlled process.

## Predictive maintenance demo in the Admin portal

The Maintenance Management page shows three predefined equipment examples with Low, Medium, or High risk, a sample service window, recommendation, and example influencing factors. **Not Implemented as AI/ML:** these values are selected from a small JavaScript list in `adminMaintenanceData.js`. There is no trained model, sensor feed, inference endpoint, or calculated failure probability. They are illustrative UI content only.

### Possible future Scikit-learn integration

A future Python service could accept validated service history, operating hours, fault reports, and inspection or telemetry readings. A Scikit-learn model would need representative historical examples labelled with a clearly defined failure outcome and time window. The model should be tested against a simple baseline and evaluated on later records not used for training. The frontend would then call a FastAPI endpoint and show the model version, prediction time, uncertainty, and recommendation for human review. None of these steps are implemented yet.
## Rental demand and revenue/profit prediction on the Reports page

The Admin Reports page shows upcoming-month demand scores by equipment category and example revenue/profit estimates. These are fixed values in `adminReportsData.js`. The buttons only switch between those sample chart values. **Not Implemented as AI/ML:** no model is trained or called, and no live bookings, market signals, fleet state, or verified costs are analyzed.

To build this later, define a prediction target and horizon, collect reliable dated booking and financial records, compare against a simple baseline, test on later unseen periods, and document uncertainty. A future API could provide predictions to the React page. Until that work is completed, the charts must be described as demo forecasts only.
## Admin chatbot implementation status

The Admin Assistant is a **rule-based demo, not AI/ML**. It checks question keywords and prepares a response from current browser sample booking, equipment, maintenance, and invoice data. Equipment popularity comes from predefined sample analytics. The typing delay is only a user-interface effect. There is no large language model, trained model, external AI API, or backend connection. Unknown questions receive a message describing what the demo can answer.
