"""
@Author: Danson zheng
@Date: 2026-06-14 23:11
@Description: Python SDK包配置：pip install依赖httpx
"""

"""AgentPK Python SDK — 编程式接入 Agent 对战平台"""

from setuptools import setup, find_packages

with open("README.md", "r") as f:
    long_description = f.read()

setup(
    name="arena-agent",
    version="0.1.0",
    description="AgentPK Python SDK — 编程式接入 AI Agent 对战平台",
    long_description=long_description,
    long_description_content_type="text/markdown",
    author="AgentPK Team",
    packages=find_packages(),
    python_requires=">=3.10",
    install_requires=[
        "httpx>=0.27.0",
    ],
    classifiers=[
        "Programming Language :: Python :: 3",
        "License :: OSI Approved :: MIT License",
    ],
)
