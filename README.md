# Parallel Sudoku Solver

This project contains a **parallelized Sudoku solver in C** (`file.c`).  
It implements both:
- **Sequential backtracking** (`h=0`).
- **Process-level parallelism** at recursion depth (`h=1`, `h=2`).

For testing, I used **easy, medium, and hard Sudoku puzzles** taken from the Kaggle dataset:  
[3 Million Sudoku Puzzles with Ratings](https://www.kaggle.com/datasets/radcliffe/3-million-sudoku-puzzles-with-ratings/data).

Benchmarking scripts (`benchmark.py` + helpers) measure execution times and save results in JSON.

## Website (GitHub Pages)

`web/` is a static website that solves a Sudoku from a photo or typed input, entirely in the browser (photos never leave the device). Grid detection uses OpenCV.js, digit reading uses Tesseract.js, and solvers can be switched.

See **[web/README.md](web/README.md)** for how it works, how to add solvers or pipelines.

## Contributors

- Mithil Pechimuthu
- Husain Malwat

## Acknowledgement

This project was completed as part of the Operating Systems course under the guidance of Prof. Abhishek Bichhawat.