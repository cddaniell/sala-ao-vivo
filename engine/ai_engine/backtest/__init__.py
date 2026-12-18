"""Backtest realista e paper trading offline."""

from .engine import BacktestConfig, BacktestResult, Trade, run_backtest

__all__ = ["BacktestConfig", "BacktestResult", "Trade", "run_backtest"]
