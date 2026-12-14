# Santa's Workshop

Niki Durzynski, CSC 4370 Project 3.

A sliding puzzle made with HTML, CSS, JavaScript, PHP and MySQL. Choose a picture, board size and difficulty, then click Shuffle. Sign in to save your games and progress.

[Play on Codd](https://codd.cs.gsu.edu/~ndurzynski1/wp/projects/NikiDurzynski_SantasWorkshop/public/)

## Setup

Run `database/schema.sql` in your assigned MySQL database. Copy `config.example.php` outside the public folder and fill in your database settings. Don't commit the completed config file.

To run locally with PHP 8 and PDO MySQL:

```sh
PUZZLE_CONFIG_FILE=/path/to/private/config.php php -S 127.0.0.1:8080 -t public
```

On Codd, set `PUZZLE_CONFIG_FILE` in `.htaccess` to the private config path.

![Puzzle screenshot](screenshot.png)
