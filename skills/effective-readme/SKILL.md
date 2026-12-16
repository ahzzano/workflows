---
name: effective-readme
description: Guidelines and principles when writing an effective README.md for projects
---

A README.md is the starting document that will first be seen by developers and potentially users of the app. 
It is important that the README.md file is tight and readable so that other developers and end-users can easily 
read through it 

# Contents 
A `README.md` file should describe the following in this order. 
1. Project Title 
    - Project titles must be descrip
2. Overview 
    - What it does 
    - Why you should use it and why not 
3. Example
    - A basic example usage
    - Nothing fance 
4. Getting Started 
    - Installation & Prerequisites 
    - Location of the following if applicable 
        - Code (Always)
        - Compiled Documentation
        - Issue Tracker 
        - Wiki 
        - Blog Posts, Screencasts, etc.
5. Design Goals 
6. Detailed usage 
    - Models and Interface 
   - Examples 
7. Competitor's Products
8. Developer Info
    - Important Components 
    - Layout of internal code tree 
    - Limitations and Known Issues 
    - Performance and Benchmarking 

The following are optional but do ask the user if they want the following to be added 
- Architecture 
    - The architectural design of the codebase
    - Preferably, this should be part of the compiled documenation. However, for smaller toy projects, a separate compiled documentation feels unnecessary
- Scope 
    - The scope of the project. 
    - The scope should have two sections. These are: Mimimum Viable Product (MVP), and Nice to Have.
        - MVP is where the absolute requirements of the project should go 
        - Nice to Have is where the extra features (but aren't required) go
    - This section is very useful for smaller projects where a design document wouldn't be present
    ```
    // example: an HTML parser

    ## Scope
    ### Minimum Viable Product 
    - [ ] Implement HTML Parsing
    ### Nice to Have
    - [ ] Implement Svelte Parsing
    ``

# Rules
## General
1. ALWAYS assume that the reader does not know anything about the project. This is your only chance to sell them on the project. Whether to use the app or contribute. 
1. If the project is a web project, The main example must either be a .gif or a video. If this is not provided, always bring this up in a code review or PR
3. Overview should be one paragraph at most. The goal is to convince users to try our product and for developers to learn more 
    about the repository
## Getting Started
1. Installation & Prerequisites must be readable and understandable by a non-technical. For reference, assume that a 13 year old that knows how a computer works should be able to install the app just by reading the documented guide
2. If the installation is too long or requires other configurations, separate this instead. Preferably, the instructions should be 
    available on a separate website (i.e. capriai.app/setup). If not applicable, create a markdown file that has the guide in a separate markdown file (preferably in the `docs/` directory if the project structure recommends so) 
    and place it there
3. Prefer to group commands together if they're all part of one step 

    Example:

    1. Install engrams 
    ```
    soulkiller install capri 
    soulkiller install johnny-silverhand
    soulkiller install talia-yang
    ```

    2. Install adapters (if using Arasaka, this step can be skipped)
    ```
    soulkiller install kangtao-adapter
    soulkiller install militech-adapter
    ```
## Scope
- Be precise with the MVP. The use cases and the capabilities of the project should be part of the scope. The overview of the MVP is part of Design Goals
- Scope should be able to function as a todo list for the developers. 
- Always use checkboxes for the scope. This allows the reader to see if the specific use case is already implemented or not
- If the user does have a design documents, Scope should not be a part of the README.md file
