import "dotenv/config.js";
import fs from "fs";

import app from "./app.js";
import { dbConnect, sqConnect } from "./core/dbconnector.js";
import { Path, KeyValuePairs } from "./models/learningPath.js";

const nodePort = process.env.NODE_PORT;

const server = async () => {
  await dbConnect()
    .then(async () => {
      console.log("DATABASE CONNECTED");
      await sqConnect()
        .then(async () => {
          app.listen(nodePort, console.log("Visit http://localhost:8000"));
          await Path.findOne({ where: { talentId: 2023 } })
            .then(async (path) => {
              if (path) {
                console.log("!!!! Default Learning Path Exits !!!!");
              } else {
                const treeData = fs.readFileSync(
                  "./defaultData/treeData.json",
                  "utf8"
                );
                const skills = fs.readFileSync(
                  "./defaultData/skill.json",
                  "utf8"
                );
                const skillSet = fs.readFileSync(
                  "./defaultData/skillSet.json",
                  "utf8"
                );
                const keys = fs.readFileSync("./defaultData/keys.json", "utf8");
                const tips = fs.readFileSync("./defaultData/tips.json", "utf8");
                const resources = fs.readFileSync(
                  "./defaultData/resources.json",
                  "utf8"
                );
                await Path.create({
                  talentId: 2023,
                  treeData: treeData,
                  tips: tips,
                  resources: resources,
                  keys: keys,
                  skills: skills,
                })
                  .then(async (path) => {
                    await KeyValuePairs.findOne({
                      where: { key: "skills" },
                    })
                      .then(async (skills) => {
                        if (skills) {
                          await skills
                            .update({
                              value: skillSet,
                            })
                            .then(() => {
                              console.log("**** Default Path Updated ****");
                            })
                            .catch((error) => {
                              console.log(error.message);
                            });
                        } else {
                          await KeyValuePairs.create({
                            key: "skills",
                            value: skillSet,
                          })
                            .then(() => {
                              console.log("**** Default Path Created ****");
                            })
                            .catch((error) => {
                              console.log(error.message);
                            });
                        }
                      })
                      .then(async () => {
                        await KeyValuePairs.findOne({
                          where: { key: "addKeyInc" },
                        }).then(async (key) => {
                          if (key) {
                            await key
                              .update({
                                value: key + 1,
                              })
                              .then(() => {
                                console.log(
                                  "**** Default  Add path Increment Key Updated ****"
                                );
                              })
                              .catch((error) => {
                                console.log(error.message);
                              });
                          } else {
                            await KeyValuePairs.create({
                              key: "addKeyInc",
                              value: JSON.parse(path.keys).length + 1,
                            })
                              .then(() => {
                                console.log(
                                  "**** Default Add path Increment Key created ****"
                                );
                              })
                              .catch((error) => {
                                console.log(error.message);
                              });
                          }
                        });
                      })
                      .catch((error) => {
                        console.log(error.message);
                      });
                  })
                  .catch((error) => {
                    console.log(error.message);
                  });
              }
            })
            .catch((error) => {
              console.log(error.message);
            });
        })
        .catch((error) => {
          console.log(error.message);
          console.log("DB NOT SEQUELIZED");
        });
    })
    .catch((error) => {
      console.log(`server stopped and error=${error}`);
    });
};

server();
