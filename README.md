<a href="https://stocks.eastus.cloudapp.azure.com"><img src="resources/banner.svg" alt="p = mv. Stocks in motion tend to stay in motion." width="100%"></a>

<p align="center">
  A momentum model that ranks the Nifty 200 every trading day.<br>
  <a href="https://stocks.eastus.cloudapp.azure.com"><b>Open the website</b></a>. You can try it without an account.
</p>

<p align="center">
  <a href="https://github.com/P0W/stock-strategies/actions/workflows/build.yml"><img src="https://github.com/P0W/stock-strategies/actions/workflows/build.yml/badge.svg?branch=main" alt="Build"></a>
  <a href="https://github.com/P0W/stock-strategies/releases/latest"><img src="https://img.shields.io/github/v/release/P0W/stock-strategies?color=17907f" alt="Latest release"></a>
</p>

## How the score works

**p = 0.4 v + 0.3 m + 0.3 T**

| | Measures | Weight |
|---|---|---|
| **v**, velocity | Price change | 40% |
| **m**, mass | Gap between the price and VWAP, the average price weighted by volume | 30% |
| **T**, temperature | 14-period RSI, turned into points. The most points go to an RSI of 65, and fewer to overheated stocks | 30% |

1. Each one is measured over a year, a month and a week, then blended 35%, 40% and 25%.
2. Each blend is compared with the other stocks that day, so 0 is average and +2 is far above it.
3. The weighted sum is the score. The 15 highest make the default list, in equal amounts.

In physics, momentum multiplies mass and velocity. This score adds its parts, so the name is an analogy. The code is in [`get_stocks.py`](backend/get_stocks.py).

![Home page, showing the top 15 stocks past a plane in 3D](resources/home.png)

## What you can do

| Momentum | Fill in smallcase |
|---|---|
| See the ranked list, build a basket and rebalance it | Copy the share counts into smallcase |
| ![Momentum page](resources/momentum.png) | ![Fill in smallcase page](resources/smallcase.png) |
| **Stock Balls** | **Broker calls** |
| Compare stocks on growth, profitability, valuation and red flags | Read what brokers are recommending |
| ![Stock Balls page](resources/stock-balls.png) | ![Broker calls page](resources/broker-calls.png) |

## Backtest

[`backtest/output.csv`](backtest/output.csv) compares rebalancing periods, numbers of stocks and investment amounts. It ranks stocks by returns alone, not by the full score above. A negative `total_capital_incurred` means profit.

## Run it yourself

<details>
<summary><b>Work on the website</b></summary>

<br>

```
cd frontend
yarn install
yarn start
```

Run `yarn test` before opening a pull request.
</details>

<details>
<summary><b>Host your own copy</b></summary>

<br>

You need a Linux server with Docker, `docker-compose` and Python 3.9, a domain name, and an Azure Storage account.

1. Fork this repository and replace these values with yours:

   | Value | Files |
   |---|---|
   | Storage account `stockstrategies` | `backend/app.py` |
   | Domain `stocks.eastus.cloudapp.azure.com` | `nginx.docker.conf`, `docker-compose.yml`, `frontend/public/index.html` |
   | Certificate email | `docker-compose.yml` |
   | Image `ghcr.io/p0w/stock-strategies` | `.github/workflows/build.yml`, `docker-compose.yml`, `deploy.sh` |

2. Let the server read and write the storage account. On an Azure VM, give its managed identity the *Storage Blob Data Contributor* role.
3. Put a first HTTPS certificate for your domain in `letsencrypt/`. It renews by itself after that.
4. Publish a release as described below, then run `./deploy.sh` on the server.
5. Install `backend/requirements.txt` on the server and run `python3.9 backend/app.py generate` once a day to build the list.
</details>

<details>
<summary><b>Publish and deploy a release</b></summary>

<br>

GitHub Actions tests every change. Tagging a commit on `main` also publishes the Docker image:

```
git tag v2.2.0
git push origin v2.2.0
```

When the release appears on GitHub, run this on the server:

```
./deploy.sh            # newest release
./deploy.sh v2.1.2     # a chosen release, or to go back
```

If the site does not respond, the script puts the previous version back.
</details>

---

For learning only, not investment advice. Momentum can reverse quickly.
